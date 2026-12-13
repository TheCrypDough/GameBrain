#include "GameBrainStage.h"
#include "GameBrainFittingStage.h"
#include "Camera/CameraComponent.h"
#include "CollisionQueryParams.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/GameViewportClient.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "Materials/MaterialInterface.h"
#include "Misc/CoreDelegates.h"
#include "Slate/SceneViewport.h"
#include "UnrealClient.h"

namespace
{
using FCoursePoint = GameBrainWeather::Vector;
using ERunState = GameBrainFlight::Status;

struct FFlightButton
{
    float X, Y, W, H;

    bool Contains(float PX, float PY) const
    {
        return PX >= X && PX < X + W && PY >= Y && PY < Y + H;
    }
};

// Input hit regions and the HUD share the same viewport coordinates.
struct FFlightControls
{
    FFlightButton Play, Restart, Change, Leave, Pause, Enter, Up, Down, Left, Right;
    FFlightControls(float Width, float Height)
    {
        const float W = FMath::Min(408.f, Width - 24);
        const float X = (Width - W) / 2;
        const float Y = FMath::Max(8.f, (Height - 256) / 2);
        Play = { X, Y + 94, W, 46 };
        Restart = { X, Y + 146, W, 46 };
        Change = { X, Y + 198, (W - 6) / 2, 46 };
        Leave = { X + (W + 6) / 2, Y + 198, (W - 6) / 2, 46 };
        Enter = { 14, 112, 152, 44 };
        Pause = { Width - 98, 18, 86, 44 };
        Up = { 61, Height - 112, 46, 46 };
        Down = { 61, Height - 62, 46, 46 };
        Left = { 11, Height - 62, 46, 46 };
        Right = { 111, Height - 62, 46, 46 };
    }
};

struct FFlightGeometry
{
    TArray<FVector> Points;
    TArray<FColor> Colors;
    TArray<int32> Indices;

    void Triangle(FVector A, FVector B, FVector C, FColor Color)
    {
        for (const FVector& V : { A, B, C })
        {
            Indices.Add(Points.Add(V));
            Colors.Add(Color);
        }
    }

    void Ring(double Y, double Radius, double Thickness, FColor Color)
    {
        auto Edge = [Y](int32 I, double R)
        {
            const double Angle = I * GameBrainWeather::Tau / 48;
            return FVector(R * std::cos(Angle), Y + R * std::sin(Angle), 0);
        };
        for (int32 I = 0; I < 48; ++I)
        {
            const FVector A = Edge(I, Radius - Thickness), B = Edge(I, Radius + Thickness);
            const FVector C = Edge(I + 1, Radius + Thickness), D = Edge(I + 1, Radius - Thickness);
            Triangle(A, B, C, Color);
            Triangle(C, D, A, Color);
        }
    }

    void Apply(UProceduralMeshComponent& Mesh, UMaterialInterface* Material)
    {
        TArray<FVector2D> UV;
        TArray<FProcMeshTangent> Tangents;
        Mesh.CreateMeshSection(0, Points, Indices, {}, UV, Colors, Tangents, false);
        Mesh.SetMaterial(0, Material);
    }
};
}

void AGameBrainStage::BuildFlight()
{
    FFlightGeometry Hull, Marker;
    FColor Gold(255, 189, 62), Cream(255, 246, 219), Orange(255, 92, 23), Ink(9, 36, 52);
    for (const double Side : { -1.0, 1.0 })
    {
        Hull.Ring(Side * .71, .38, .05, Ink);
        Hull.Ring(Side * .71, .30, .025, Cream);
        Hull.Triangle(FVector(.15, 0, -.02), FVector(0, Side * .94, -.02), FVector(-.18, 0, -.02), Cream);
        Hull.Triangle(FVector(.88, 0, 0), FVector(-.7, Side * .31, 0), FVector(-.54, 0, .21), Orange);
        Hull.Triangle(FVector(.61, 0, .13), FVector(-.06, Side * .2, .17), FVector(-.08, 0, .29), Ink);
        Hull.Triangle(FVector(-.35, Side * .16, .14), FVector(-.75, Side * .25, .32), FVector(-.7, Side * .3, 0), Cream);
        Marker.Triangle(FVector(.23, 0, 0), FVector(0, .23 * Side, 0), FVector(-.23, 0, .14), Gold);
    }
    Marker.Ring(0, 1, .05, Gold);
    Hull.Apply(*Aircraft, FlightMaterial);
    Marker.Apply(*Beacon, FlightMaterial);
    Aircraft->SetWorldScale3D(FVector(Course.radius * 35));
    Beacon->SetWorldScale3D(FVector(Course.radius * 100));
    FCoreDelegates::ApplicationWillDeactivateDelegate.AddUObject(this, &AGameBrainStage::PauseFlight);
    FCoreDelegates::ApplicationWillEnterBackgroundDelegate.AddUObject(this, &AGameBrainStage::PauseFlight);
    ResetFlight();
}

void AGameBrainStage::EndPlay(const EEndPlayReason::Type EndPlayReason)
{
    FCoreDelegates::ApplicationWillDeactivateDelegate.RemoveAll(this);
    FCoreDelegates::ApplicationWillEnterBackgroundDelegate.RemoveAll(this);
    Super::EndPlay(EndPlayReason);
}

void AGameBrainStage::PauseFlight()
{
    if (bTrial) bTrialMenu = true;
}

void AGameBrainStage::ResetFlight()
{
    Trial = {};
    bTrial = true;
    bTrialMenu = true;
    bFlying = true;
    bInspectFitting = false;
    Seconds = NextSurface = 0;
    StrikeSlot = -1;
    ThunderQueue.Reset();
    WakeVelocity = {};
    Aircraft->SetVisibility(true);
    Aircraft->SetWorldRotation(FRotator::ZeroRotator);
    Buoy->SetVisibility(false);
    if (FittedOperator) FittedOperator->SetActorHiddenInGame(true);
}

double AGameBrainStage::FlightAltitude(FCoursePoint Point) const
{
    FCollisionQueryParams Query(SCENE_QUERY_STAT(GameBrainFlightGround), true, this);
    if (FittedOperator) Query.AddIgnoredActor(FittedOperator.Get());
    FHitResult Hit;
    const FVector From(Point.north * 100, Point.east * 100, (FMath::Max(Highest, Profile.waterLevel) + 25) * 100);
    const FVector To(From.X, From.Y, (Profile.waterLevel - 30000) * 100);
    double Floor = Profile.waterLevel * 100;
    if (GetWorld()->LineTraceSingleByChannel(Hit, From, To, ECC_Visibility, Query))
        Floor = FMath::Max(Floor, Hit.ImpactPoint.Z);
    return Floor + FMath::Max(250.0, Course.radius * 135);
}

bool AGameBrainStage::UpdateFlight(AGameBrainExplorer& Explorer, APlayerController& Controller, double Step, bool& Reset)
{
    int32 ViewWidth = 0, ViewHeight = 0;
    Controller.GetViewportSize(ViewWidth, ViewHeight);
    const FFlightControls UI(ViewWidth, ViewHeight);
    auto Pressed = [&](const FKey& Key) { return Controller.WasInputKeyJustPressed(Key); };
    auto Pointer = [&](const FFlightButton& Bounds, bool JustPressed)
    {
        float X = 0, Y = 0;
        if ((JustPressed ? Pressed(EKeys::LeftMouseButton) : Controller.IsInputKeyDown(EKeys::LeftMouseButton))
            && Controller.GetMousePosition(X, Y) && Bounds.Contains(X, Y)) return true;
        for (int32 I = 0; I < 2; ++I)
        {
            bool Down = false;
            Controller.GetInputTouchState(static_cast<ETouchIndex::Type>(I), X, Y, Down);
            if (Down && (!JustPressed || Pressed(I == 0 ? EKeys::Touch1 : EKeys::Touch2)) && Bounds.Contains(X, Y)) return true;
        }
        return false;
    };
    if (!bFlightInput)
    {
        Controller.SetShowMouseCursor(true);
        Controller.SetInputMode(FInputModeGameAndUI().SetHideCursorDuringCapture(false));
        bFlightInput = true;
    }
    // An editor panel can take keyboard focus without backgrounding the application.
    bool Focused = true;
#if PLATFORM_DESKTOP
    const UGameViewportClient* Client = GetWorld()->GetGameViewport();
    FViewport* GameView = Client ? Client->Viewport : nullptr;
    Focused = GameView && GameView->HasFocus() && GameView->IsForegroundWindow();
#endif
    if (!Focused)
    {
        if (!bTrial) return false;
        PauseFlight();
    }
    else if (!bTrial)
    {
        if (!Pressed(EKeys::T) && !Pointer(UI.Enter, true)) return false;
        ResetFlight();
    }
    else if (Pressed(EKeys::T) || (bTrialMenu && Pointer(UI.Leave, true)))
    {
        bTrial = false;
        Reset = true;
        Aircraft->SetVisibility(false);
        Beacon->SetVisibility(false);
        Buoy->SetVisibility(bExpectsFitting);
        if (FittedOperator) FittedOperator->SetActorHiddenInGame(false);
        Fog->SetStartDistance(0);
        return false;
    }
    else if (Reset || (bTrialMenu && Pointer(UI.Restart, true)))
    {
        ResetFlight();
        bTrialMenu = false;
    }
    else if (bTrialMenu && !OtherFrames.empty() && (Pressed(EKeys::Tab) || Pointer(UI.Change, true)))
    {
        Profile.frames.swap(OtherFrames);
        bAlternate = !bAlternate;
        ResetFlight();
    }
    else if (bTrialMenu && (Pressed(EKeys::Enter) || Pressed(EKeys::SpaceBar) || Pressed(EKeys::P) || Pointer(UI.Play, true)))
    {
        if (Trial.status == ERunState::Finished || Trial.status == ERunState::Expired) ResetFlight();
        bTrialMenu = false;
    }
    else if (!bTrialMenu && (Pressed(EKeys::P) || Pointer(UI.Pause, true))) bTrialMenu = true;

    if (!bTrialMenu)
    {
        auto Held = [&](const FKey& Key, const FKey& Arrow, const FFlightButton& Pad)
        {
            return Controller.IsInputKeyDown(Key) || Controller.IsInputKeyDown(Arrow) || Pointer(Pad, false) ? 1.0 : 0.0;
        };
        const FCoursePoint Input = {
            Held(EKeys::D, EKeys::Right, UI.Right) - Held(EKeys::A, EKeys::Left, UI.Left),
            Held(EKeys::W, EKeys::Up, UI.Up) - Held(EKeys::S, EKeys::Down, UI.Down)
        };
        const auto Wind = GameBrainWeather::wind(Profile, GameBrainWeather::sample(Profile, Trial.elapsed),
            OriginEast + Trial.point.east, OriginNorth + Trial.point.north);
        Trial.advance(Course, Input, Wind, Step);
        if (Trial.status == ERunState::Finished)
        {
            double& Time = Best[bAlternate ? 1 : 0];
            if (Time == 0 || Trial.elapsed < Time) Time = Trial.elapsed;
            bTrialMenu = true;
        }
        else if (Trial.status == ERunState::Expired) bTrialMenu = true;
    }

    Seconds = Trial.elapsed;
    WaterFocus = Trial.point;
    const double Radius = Course.radius * 100;
    double Z = FlightAltitude(Trial.point);
    if (Seconds > 0) Z = FMath::Max(Z, Aircraft->GetComponentLocation().Z - 3 * Step * Radius);
    const FVector Pilot(Trial.point.north * 100, Trial.point.east * 100, Z);
    Aircraft->SetWorldLocation(Pilot);
    if (std::hypot(Trial.velocity.east, Trial.velocity.north) > Course.speed * .05)
        Aircraft->SetWorldRotation(FRotator(-8, FMath::RadiansToDegrees(std::atan2(Trial.velocity.east, Trial.velocity.north)), 0));
    Beacon->SetVisibility(Trial.reached < Course.gates.size());
    if (Trial.reached < Course.gates.size())
    {
        const auto Gate = Course.gates[Trial.reached];
        Beacon->SetWorldLocationAndRotation(FVector(Gate.north * 100, Gate.east * 100, FlightAltitude(Gate)), FRotator(0, Seconds * 90, 0));
    }
    const double Zoom = Radius * FMath::Max(1.0, ViewWidth / FMath::Max(1.0, double(ViewHeight)) * .77);
    const FVector Eye = Pilot + FVector(-2.7, 0, 5) * Zoom;
    Explorer.View->SetRelativeRotation(FRotator::ZeroRotator);
    Explorer.SetActorLocationAndRotation(Eye, (Pilot + FVector(.6 * Zoom, 0, 0) - Eye).Rotation());
    Fog->SetStartDistance(FVector::Dist(Eye, Pilot));
    const auto Weather = GameBrainWeather::sample(Profile, Seconds);
    UpdateStorm(Weather, Eye);
    UpdateRain(Weather, Eye);
    UpdateTraffic(Weather.seconds);
    if (Seconds >= NextSurface)
    {
        UpdateWater(Weather);
        UpdatePlants(Weather, Eye);
        NextSurface = Seconds + 1.0 / 30;
    }
    return true;
}

bool AGameBrainEnvironmentHUD::DrawFlight(const AGameBrainStage& Stage)
{
    const auto& Course = Stage.Course;
    if (Course.gates.empty() || !Stage.IsActorTickEnabled()) return false;
    const auto& Trial = Stage.Trial;
    const FFlightControls UI(Canvas->ClipX, Canvas->ClipY);
    const FLinearColor Ink(.012, .04, .065, .94), Gold(1, .68, .19), Mint(.27, .95, .78);
    auto Action = [&](const FFlightButton& Region, const FString& Label)
    {
        DrawRect(Ink, Region.X, Region.Y, Region.W, Region.H);
        DrawText(Label, Gold, Region.X + 12, Region.Y + 13, GEngine->GetSmallFont(), 1.1f);
    };
    if (!Stage.bTrial)
    {
        Action(UI.Enter, TEXT("Flight time trial   T"));
        return false;
    }
    const int32 Count = static_cast<int32>(Course.gates.size());
    const int32 Reached = static_cast<int32>(Trial.reached);
    const FString Progress = FString::Printf(TEXT("%d/%d beacons    %.1f s left"), Reached, Count, Course.seconds - Trial.elapsed);
    if (Stage.bTrialMenu)
    {
        if (!Stage.SourceCredit.IsEmpty())
            DrawText(Stage.SourceCredit, FLinearColor::White, 14, Canvas->ClipY - 48, GEngine->GetSmallFont());
        const float X = UI.Play.X, Y = UI.Play.Y - 94;
        DrawRect(Ink, X, Y, UI.Play.W, 90);
        const FString Title = Trial.status == ERunState::Finished ? FString::Printf(TEXT("Course complete   %.1f s"), Trial.elapsed) :
            Trial.status == ERunState::Expired ? TEXT("Time's up") : Trial.status == ERunState::Running ? TEXT("Flight paused") : Stage.CourseTitle;
        DrawText(Title.Left(36), Gold, X + 12, Y + 8, GEngine->GetSmallFont(), 1.2f);
        DrawText(Progress, FLinearColor::White, X + 12, Y + 30, GEngine->GetSmallFont());
        DrawText(TEXT("Steer with WASD, arrows or the pad"), FLinearColor::White, X + 12, Y + 49, GEngine->GetSmallFont());
        const double Record = Stage.Best[Stage.bAlternate ? 1 : 0];
        FString Take = Stage.bAlternate ? TEXT("Alternate weather") : TEXT("Main weather");
        if (Record > 0) Take += FString::Printf(TEXT("   Best %.1f s"), Record);
        DrawText(Take, Mint, X + 12, Y + 68, GEngine->GetSmallFont());
        Action(UI.Play, Trial.status == ERunState::Running ? TEXT("Resume   P") :
            Trial.status == ERunState::Ready ? TEXT("Start flight   Enter") : TEXT("Fly again   Enter"));
        Action(UI.Restart, TEXT("Restart   R"));
        if (!Stage.OtherFrames.empty()) Action(UI.Change, TEXT("Weather   Tab"));
        Action(UI.Leave, TEXT("Explore   T"));
        return true;
    }
    Action(UI.Pause, TEXT("Pause P"));
    Action(UI.Left, TEXT("<"));
    Action(UI.Right, TEXT(">"));
    Action(UI.Up, TEXT("^"));
    Action(UI.Down, TEXT("v"));
    const auto Target = Course.gates[Trial.reached];
    const double East = Target.east - Trial.point.east, North = Target.north - Trial.point.north;
    const TCHAR* Bearing[] = { TEXT("N"), TEXT("NE"), TEXT("E"), TEXT("SE"), TEXT("S"), TEXT("SW"), TEXT("W"), TEXT("NW") };
    const int32 Heading = (8 + FMath::RoundToInt(std::atan2(East, North) * 8 / GameBrainWeather::Tau)) % 8;
    const auto State = GameBrainWeather::sample(Stage.Profile, Trial.elapsed);
    const auto Wind = GameBrainWeather::wind(Stage.Profile, State, Stage.OriginEast + Trial.point.east, Stage.OriginNorth + Trial.point.north);
    DrawRect(Ink, 12, 14, FMath::Min(295.f, Canvas->ClipX - 116), 62);
    DrawText(Progress, Mint, 20, 22, GEngine->GetSmallFont());
    DrawText(FString::Printf(TEXT("%s %.0f m    Wind %.1f m/s"), Bearing[Heading], std::hypot(East, North),
        std::hypot(Wind.east, Wind.north)), Gold, 20, 45, GEngine->GetSmallFont());
    const float Width = FMath::Min(190.f, Canvas->ClipX - 180);
    const float X = Canvas->ClipX - Width - 12, Y = Canvas->ClipY - 125;
    DrawRect(Ink, X, Y, Width, 110);
    const double Ratio = FMath::Min((Width - 16) / (Course.high.east - Course.low.east), 94 / (Course.high.north - Course.low.north));
    auto Position = [&](FCoursePoint Point)
    {
        return FVector2D(X + Width * .5 + (Point.east - (Course.high.east + Course.low.east) * .5) * Ratio,
            Y + 55 - (Point.north - (Course.high.north + Course.low.north) * .5) * Ratio);
    };
    FVector2D Last = Position({});
    for (int32 I = 0; I < Count; ++I)
    {
        const FVector2D Next = Position(Course.gates[I]);
        DrawLine(Last.X, Last.Y, Next.X, Next.Y, Gold, 1.5f);
        DrawRect(I == Reached ? Gold : (I < Reached ? Mint : FLinearColor::White), Next.X - 4, Next.Y - 4, 8, 8);
        Last = Next;
    }
    const auto Dot = Position(Trial.point);
    DrawRect(FLinearColor(.06, .95, 1), Dot.X - 4, Dot.Y - 4, 8, 8);
    return true;
}
