#include "GameBrainStage.h"
#include "StageControls.h"
#include "GameBrainFittingStage.h"
#include "Camera/CameraComponent.h"
#include "CollisionQueryParams.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/World.h"
#include "Misc/CoreDelegates.h"

void AGameBrainStage::BuildRescue()
{
    FFlightGeometry Launch, Raft;
    const FColor Ink(9, 36, 52), Gold(255, 192, 43), Orange(255, 84, 21), Cream(255, 246, 219);
    auto Box = [](FFlightGeometry& Mesh, FVector Center, FVector Half, FColor Color)
    {
        const FVector Axes[] = { FVector(Half.X, 0, 0), FVector(0, Half.Y, 0), FVector(0, 0, Half.Z) };
        for (int I = 0; I < 3; ++I) for (double Sign : {-1., 1.})
        {
            const FVector P = Center + Axes[I] * Sign, A = Axes[(I + 1) % 3], B = Axes[(I + 2) % 3] * Sign;
            Mesh.Triangle(P - A - B, P + A - B, P + A + B, Color);
            Mesh.Triangle(P + A + B, P - A + B, P - A - B, Color);
        }
    };
    Box(Launch, FVector(-.28, 0, -.04), FVector(1.73, .82, .21), Ink);
    Box(Launch, FVector(-.28, 0, .18), FVector(1.72, .74, .05), Cream);
    Box(Launch, FVector(.91, 0, .49), FVector(.19, .57, .29), Ink);
    Box(Launch, FVector(-2.08, 0, .14), FVector(.26, .28, .44), Orange);
    for (double Side : {-1., 1.})
    {
        Box(Launch, FVector(-.28, .82 * Side, .14), FVector(1.73, .2, .22), Orange);
        const FVector Bow(2.46, 0, .37), Rail(1.45, 1.02 * Side, .36), Keel(1.45, 0, -.25);
        Launch.Triangle(Bow, Rail, Keel, Ink);
        Launch.Triangle(Bow, Rail, FVector(1.45, 0, .22), Orange);
        Box(Raft, FVector(0, Side * .64, .35), FVector(.31, .3, .35), Orange);
        Box(Raft, FVector(0, Side * .64, .87), FVector(.19), Cream);
    }
    Raft.Ring(0, .7, .7, Ink);
    Raft.Ring(0, 1.51, .2, Gold);
    Box(Raft, FVector(0, 0, 1.55), FVector(.035, .035, 1.55), Cream);
    Box(Raft, FVector(0, .46, 2.84), FVector(.04, .47, .28), Orange);
    Launch.Apply(*Aircraft, FlightMaterial);
    Raft.Apply(*Beacon, FlightMaterial);
    Aircraft->SetWorldScale3D(FVector(100.));
    Beacon->SetWorldScale3D(FVector(100.));
    Aircraft->SetVisibility(true);
    Buoy->SetVisibility(false);
    FCoreDelegates::ApplicationWillDeactivateDelegate.AddUObject(this, &AGameBrainStage::PauseFlight);
    FCoreDelegates::ApplicationWillEnterBackgroundDelegate.AddUObject(this, &AGameBrainStage::PauseFlight);
    ResetRescue();
}

void AGameBrainStage::ResetRescue()
{
    Rescue.Reset(Profile.waterLevel);
    bTrialMenu = true;
    Seconds = NextSurface = 0;
    StrikeSlot = -1;
    ThunderQueue.Reset();
    WaterFocus = WakeVelocity = {};
    WearMotion = {};
    if (FittedOperator) FittedOperator->ResetFitting();
}

void AGameBrainStage::UpdateRescue(AGameBrainExplorer& Explorer, APlayerController& Controller, double Step)
{
    int32 ViewWidth = 0, ViewHeight = 0;
    Controller.GetViewportSize(ViewWidth, ViewHeight);
    const FFlightControls UI(ViewWidth, ViewHeight);
    auto Pressed = [&](const FKey& Key) { return Controller.WasInputKeyJustPressed(Key); };
    if (!StageFocused(Controller)) bTrialMenu = true;
    else if (Pressed(EKeys::R) || (bTrialMenu && UI.Restart.PressedBy(Controller, true))) ResetRescue();
    else if (Pressed(EKeys::V) || (bTrialMenu && UI.Leave.PressedBy(Controller, true))) bBowView = !bBowView;
    else if (bTrialMenu && !OtherFrames.empty() && (Pressed(EKeys::Tab) || UI.Change.PressedBy(Controller, true)))
    {
        Profile.frames.swap(OtherFrames);
        bAlternate = !bAlternate;
        ResetRescue();
    }
    else if (Pressed(EKeys::P) || Pressed(EKeys::SpaceBar) ||
        (bTrialMenu ? Pressed(EKeys::Enter) || UI.Play.PressedBy(Controller, true) : UI.Pause.PressedBy(Controller, true)))
    {
        if (Rescue.Finished()) ResetRescue();
        bTrialMenu = !bTrialMenu;
    }
    const double Dt = bTrialMenu ? 0. : std::min(Step, .05);
    if (Rescue.Underway) Seconds += Dt;
    const auto Weather = GameBrainWeather::sample(Profile, Seconds);
    auto SurfaceAt = [&](double X, double Z) { return WaterAt(Weather, FVector(-Z * 100, X * 100, 0)); };
    if (!Rescue.Underway) Rescue.Y = SurfaceAt(0, 0) + .17;
    if (Dt > 0)
    {
        auto Held = [&](const FKey& Key, const FKey& Arrow, const FFlightButton& Pad)
        {
            return Controller.IsInputKeyDown(Key) || Controller.IsInputKeyDown(Arrow) || Pad.PressedBy(Controller, false) ? 1.0 : 0.0;
        };
        const double Wheel = Held(EKeys::D, EKeys::Right, UI.Right) - Held(EKeys::A, EKeys::Left, UI.Left);
        const double Throttle = Held(EKeys::W, EKeys::Up, UI.Up) - Held(EKeys::S, EKeys::Down, UI.Down);
        Rescue.Pilot(Dt, Throttle, Wheel, Weather, SurfaceAt);
        if (Rescue.Finished()) bTrialMenu = true;
    }
    VesselPosition = FVector(-Rescue.Z, Rescue.X, Rescue.Y) * 100;
    VesselRotation = FRotator(FMath::RadiansToDegrees(Rescue.Pitch), FMath::RadiansToDegrees(Rescue.Heading),
        -FMath::RadiansToDegrees(Rescue.Roll));
    Aircraft->SetWorldLocationAndRotation(VesselPosition, VesselRotation);
    Beacon->SetVisibility(!Rescue.Finished());
    if (!Rescue.Finished())
    {
        const auto& Crew = Rescue.Target();
        Beacon->SetWorldLocation(FVector(-Crew.z, Crew.x, SurfaceAt(Crew.x, Crew.z) + .23) * 100);
    }
    if (bExpectsFitting && Rescue.Underway && Dt > 0) PlaceOperator(Weather, Dt);
    WaterFocus = { Rescue.X, -Rescue.Z };
    WakeVelocity = { Rescue.Vx - Weather.current.east, -Rescue.Vz - Weather.current.north };
    const FRotator Yaw(0, VesselRotation.Yaw, 0);
    FVector Eye = VesselPosition + Yaw.RotateVector(bBowView ? FVector(110, 0, 170) : FVector(-950, 0, 480));
    Eye.Z = FMath::Max(Eye.Z, 100 * (SurfaceAt(Eye.Y / 100, -Eye.X / 100) + .85));
    if (Basin.valid())
    {
        FCollisionQueryParams Query(SCENE_QUERY_STAT(GameBrainRescueGround), true, this);
        if (FittedOperator) Query.AddIgnoredActor(FittedOperator.Get());
        FHitResult Hit;
        const FVector From(Eye.X, Eye.Y, (FMath::Max(Highest, Profile.waterLevel) + 25) * 100);
        if (GetWorld()->LineTraceSingleByChannel(Hit, From, Eye - FVector(0, 0, 140), ECC_Visibility, Query))
            Eye.Z = FMath::Max(Eye.Z, Hit.ImpactPoint.Z + 140);
    }
    const FVector LookAt = VesselPosition + Yaw.RotateVector(FVector(bBowView ? 1550 : 550, 0, 70));
    Explorer.View->SetRelativeRotation(FRotator::ZeroRotator);
    Explorer.SetActorLocationAndRotation(Eye, (LookAt - Eye).Rotation());
    Fog->SetStartDistance(FVector::Dist(Eye, VesselPosition));
    UpdateStageWeather(Weather, Eye);
}

bool AGameBrainEnvironmentHUD::DrawRescue(const AGameBrainStage& Stage)
{
    const auto& Run = Stage.Rescue;
    if (Run.chart.rafts.empty() || !Stage.IsActorTickEnabled()) return false;
    const FFlightControls UI(Canvas->ClipX, Canvas->ClipY);
    const FLinearColor Ink(.012, .04, .065, .94), Gold(1, .68, .19), Mint(.27, .95, .78);
    auto Action = [&](const FFlightButton& Region, const FString& Label)
    {
        DrawRect(Ink, Region.X, Region.Y, Region.W, Region.H);
        DrawText(Label, Gold, Region.X + 7, Region.Y + 13, GEngine->GetSmallFont());
    };
    const FString Progress = FString::Printf(TEXT("%d/%d crews safe    %.1f s"), static_cast<int32>(Run.Aboard),
        static_cast<int32>(Run.Rafts.size()), Run.Elapsed);
    if (Stage.bTrialMenu)
    {
        const float X = UI.Play.X, Y = UI.Play.Y - 94;
        DrawRect(Ink, X, Y, UI.Play.W, 90);
        DrawText(Run.Finished() ? TEXT("All crews aboard") : Run.Elapsed > 0 ? TEXT("Rescue paused") : TEXT("Sea rescue"),
            Gold, X + 12, Y + 8, GEngine->GetSmallFont(), 1.2f);
        DrawText(Progress, FLinearColor::White, X + 12, Y + 30, GEngine->GetSmallFont());
        DrawText(TEXT("WASD or arrows   S to brake and reverse"), FLinearColor::White, X + 12, Y + 49, GEngine->GetSmallFont());
        DrawText(Stage.bAlternate ? TEXT("Alternate weather") : TEXT("Main weather"), Mint, X + 12, Y + 68, GEngine->GetSmallFont());
        Action(UI.Play, Run.Finished() ? TEXT("Play again") : Run.Elapsed > 0 ? TEXT("Resume") : TEXT("Start rescue"));
        Action(UI.Restart, TEXT("Restart   R"));
        if (!Stage.OtherFrames.empty()) Action(UI.Change, TEXT("Weather   Tab"));
        Action(UI.Leave, Stage.bBowView ? TEXT("Chase view   V") : TEXT("Bow view   V"));
        if (!Stage.SourceCredit.IsEmpty())
            DrawText(Stage.SourceCredit, FLinearColor::White, 14, Canvas->ClipY - 48, GEngine->GetSmallFont());
        return true;
    }
    const double Bearing = std::remainder(FMath::RadiansToDegrees(Run.Bearing()), 360.);
    const FString CourseHint = std::abs(Bearing) < 5 ? TEXT("Ahead") :
        FString::Printf(TEXT("%s %.0f deg"), Bearing < 0 ? TEXT("Left") : TEXT("Right"), std::abs(Bearing));
    DrawRect(Ink, 12, 14, FMath::Min(326.f, Canvas->ClipX - 116), 94);
    DrawText(Progress, FLinearColor::White, 20, 20, GEngine->GetSmallFont());
    DrawText(FString::Printf(TEXT("%s    %.0f m"), *CourseHint, Run.Distance()), Gold, 20, 41, GEngine->GetSmallFont());
    DrawText(FString::Printf(TEXT("%.1f m/s over %s"), Run.Speed, Run.chart.moored ? TEXT("ground") : TEXT("water")),
        Mint, 20, 62, GEngine->GetSmallFont());
    const FString Hint = Run.Grounded ? TEXT("Grounded - reverse and turn") : Run.Alongside > 0 ?
        FString::Printf(TEXT("Hold alongside   %.0f%%"), 100 * Run.Alongside / Run.chart.alongsideSeconds) :
        FString::Printf(TEXT("Within %.0f m   Slow to %.1f m/s"), Run.chart.pickupRadius, Run.chart.pickupSpeed);
    DrawText(Hint, FLinearColor::White, 20, 83, GEngine->GetSmallFont());
    Action(UI.Pause, TEXT("Pause   P"));
    Action(UI.Left, TEXT("Left"));
    Action(UI.Right, TEXT("Right"));
    Action(UI.Up, TEXT("Go"));
    Action(UI.Down, TEXT("Brake"));
    return true;
}
