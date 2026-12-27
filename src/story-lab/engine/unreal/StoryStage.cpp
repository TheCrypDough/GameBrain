#include "StoryStage.h"
#include "Camera/CameraComponent.h"
#include "CollisionQueryParams.h"
#include "CollisionShape.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/SceneComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "Materials/MaterialInterface.h"
#include "Modules/ModuleManager.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, GameBrainStory, "GameBrainStory");

AGameBrainStoryMode::AGameBrainStoryMode()
{
    DefaultPawnClass = nullptr;
    HUDClass = AGameBrainStoryHUD::StaticClass();
}

AGameBrainStoryStage::AGameBrainStoryStage()
{
    PrimaryActorTick.bCanEverTick = true;
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("SetRoot")));
    View = CreateDefaultSubobject<UCameraComponent>(TEXT("StoryCamera"));
    View->SetupAttachment(RootComponent);
    View->bConstrainAspectRatio = false;
    for (const TCHAR* Label : { TEXT("Ferry"), TEXT("FerryModel"), TEXT("FerryPlate"), TEXT("FerryArm"),
        TEXT("School"), TEXT("SchoolModel"), TEXT("SchoolPlate"), TEXT("SchoolArm") })
    {
        auto* Part = CreateDefaultSubobject<UStaticMeshComponent>(FName(Label));
        Part->SetupAttachment(RootComponent);
        Part->SetMobility(EComponentMobility::Movable);
        Part->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Vessels.Add(Part);
    }
}

bool AGameBrainStoryStage::AddStoryRoom(int32 Index, const TArray<AActor*>& Members, FRotator SunAngle,
    FLinearColor SunColor, float Intensity)
{
    if (Index != Rooms.Num() || Index >= 3 || Members.IsEmpty() || HasActorBegunPlay()) return false;
    FGameBrainStoryRoom Room;
    for (AActor* Item : Members)
    {
        if (!IsValid(Item) || Item == this) return false;
        Room.Members.Add(Item);
    }
    Room.SunAngle = SunAngle;
    Room.SunColor = SunColor;
    Room.Intensity = Intensity;
    Rooms.Add(MoveTemp(Room));
    return true;
}

bool AGameBrainStoryStage::PrepareStage(UStaticMesh* Ferry, UStaticMesh* School, UStaticMesh* Cylinder,
    UMaterialInterface* Brass, float Yaw, FVector Axes, AActor* Sun)
{
    KeyLight = Sun;
    if (Ferry || School)
    {
        if (!Ferry || !School || !Cylinder || !Brass) return false;
        MeshYaw = Yaw;
        MeshScale = Axes;
        for (int32 Id = 0; Id < Vessels.Num(); ++Id)
        {
            const bool Stand = Id % 4 >= 2;
            Vessels[Id]->SetStaticMesh(Stand ? Cylinder : Id < 4 ? Ferry : School);
            if (Stand) Vessels[Id]->SetMaterial(0, Brass);
        }
    }
    return PreviewOpening();
}

bool AGameBrainStoryStage::PreviewOpening()
{
    using namespace GameBrainStory;
    bReady = false;
    if (!IsValid(KeyLight.Get()) || !KeyLight->FindComponentByClass<UDirectionalLightComponent>()
        || !LoadStory(Scripts, Story) || Scripts.Num() != Rooms.Num()) return false;
    TSet<AActor*> Assigned;
    for (int32 Index = 0; Index < Rooms.Num(); ++Index)
    {
        if (Rooms[Index].Members.IsEmpty()) return false;
        for (const auto& Item : Rooms[Index].Members)
        {
            if (!IsValid(Item.Get()) || Assigned.Contains(Item.Get()) || Item.Get() == this || Item == KeyLight) return false;
            Assigned.Add(Item.Get());
        }
        if (Scripts[Index].Boats)
            for (const auto& Part : Vessels)
                if (!Part || !Part->GetStaticMesh()) return false;
    }
    VisibleRoom = -1;
    Start(false);
    bReady = true;
    return true;
}

void AGameBrainStoryStage::ShowRoom()
{
    if (VisibleRoom == Story.Slot) return;
    VisibleRoom = Story.Slot;
    for (int32 Index = 0; Index < Rooms.Num(); ++Index)
    {
        const bool Active = Index == VisibleRoom;
        for (const auto& Item : Rooms[Index].Members)
        {
            if (!IsValid(Item.Get())) continue;
            Item->SetActorHiddenInGame(!Active);
            Item->SetActorEnableCollision(Active);
#if WITH_EDITOR
            if (GetWorld()->WorldType == EWorldType::Editor) Item->SetIsTemporarilyHiddenInEditor(!Active);
#endif
        }
    }
    const auto& Room = Rooms[VisibleRoom];
    if (IsValid(KeyLight.Get()))
    {
        KeyLight->SetActorRotation(Room.SunAngle);
        if (auto* Sun = KeyLight->FindComponentByClass<UDirectionalLightComponent>())
        {
            Sun->SetIntensity(Room.Intensity);
            Sun->SetLightColor(Room.SunColor);
        }
    }
    if (!Scripts[VisibleRoom].Boats)
        for (const auto& Part : Vessels) Part->SetVisibility(false);
}

void AGameBrainStoryStage::BeginPlay()
{
    Super::BeginPlay();
    bReady = PreviewOpening();
    if (!bReady)
    {
        UE_LOG(LogTemp, Error, TEXT("Check GameBrainData/story.json and the saved playable scene."));
        SetActorTickEnabled(false);
    }
}

void AGameBrainStoryStage::DrawVessel(int32 First, const GameBrainStory::BoatPose& Pose)
{
    // A change of handedness reverses each rotation axis. Preserve Y-X-Z order.
    const FQuat Import = FRotator(0, MeshYaw, 0).Quaternion();
    auto Set = [&](int32 Id, bool Visible, const FVector& Origin, const FQuat& Spin, const FVector& Scale)
    {
        auto* Part = Vessels[First + Id].Get();
        Part->SetVisibility(Visible);
        if (Visible) Part->SetWorldTransform(FTransform(Spin, Origin, Scale));
    };
    const FQuat Roll(FVector::ForwardVector, Pose.Angles.Z);
    const FQuat Rotation = FQuat(FVector::UpVector, -Pose.Angles.Y) * FQuat(FVector::RightVector, -Pose.Angles.X) * Roll;
    Set(0, Pose.Size > .001, Pose.Position, Rotation * Import, MeshScale * Pose.Size);
    const bool Visible = Pose.Stem > .001;
    Set(1, Visible, Pose.Platform + FVector(0, 0, Pose.Scale * 2.2), FQuat(FVector::UpVector, -Pose.Turn) * Roll * Import,
        MeshScale * (Pose.Scale * .063));
    Set(2, Visible, Pose.Platform - FVector(0, 0, Pose.Scale * 3), FQuat::Identity, FVector(.67, .67, .044) * Pose.Scale);
    const FVector Pivot(880, 0, 149);
    const FVector Arm = Pose.Platform - Pivot;
    Set(3, Visible, Pivot + Arm * .5, FQuat::FindBetweenNormals(FVector::UpVector, Arm.GetSafeNormal()),
        FVector(.024 * Pose.Stem, .024 * Pose.Stem, Arm.Size() * .01));
}

void AGameBrainStoryStage::Start(bool Play)
{
    Remainder = 0;
    Sent = 0;
    bSaved = false;
    Story.Begin(Play);
    ShowFrame();
}

void AGameBrainStoryStage::SendChoices()
{
    const auto& Current = Story.Current;
    if (Sent == Current.Count && (bSaved || !Story.Complete || !Story.Player.IsPlay())) return;
    TArray<FGameBrainChoice> Choices;
    for (int32 Index = 0; Index < Current.Count; ++Index)
    {
        const auto& Step = Current.Steps[Index];
        const auto& Result = Scripts[Step.Room].Outcome(Step.Branch);
        auto& Item = Choices.AddDefaulted_GetRef();
        Item.Room = Step.Room;
        Item.Destination = Step.Destination;
        Item.bSkipped = Step.Skipped;
        Item.Branch = Step.Branch == GameBrainStory::Route::Left ? TEXT("left") : TEXT("right");
        Item.Action = Result.Action;
        Item.Value = Result.Value;
        Item.Later = Result.Later;
    }
    // A long tick can cross both handoffs. Emit every outcome in order.
    const bool Interactive = Story.Player.IsPlay();
    const bool Save = Interactive && Story.Complete && !bSaved;
    const int32 First = Sent;
    Sent = Choices.Num();
    if (Save) bSaved = true;
    for (int32 Index = First; Index < Choices.Num(); ++Index)
    {
        const auto& Item = Choices[Index];
        Decided.Broadcast(Interactive, Item.bSkipped, Item.Branch, Item.Action, Item.Value, Item.Later);
    }
    if (Save) Completed.Broadcast(Choices);
}

void AGameBrainStoryStage::ShowFrame()
{
    ShowRoom();
    const auto& Player = Story.Player;
    const auto& Script = Scripts[Story.Slot];
    const auto& Sample = Script.Sample(Player.View());
    View->SetFieldOfView(Sample.Fov);
    if (Player.Waiting()) ReturnToMark();
    else View->SetWorldLocationAndRotation(Sample.Eye, Sample.Aim);
    if (Script.Boats)
    {
        DrawVessel(0, Sample.Ferry);
        DrawVessel(4, Sample.School);
    }
    SendChoices();
}

void AGameBrainStoryStage::Action(FName Button)
{
    if (!bReady) return;
    auto& Player = Story.Player;
    if (Button == TEXT("Play")) { Start(true); return; }
    if (Button == TEXT("Watch")) { Start(false); return; }
    if (Button == TEXT("Pause")) { Player.Pause(Player.IsRunning()); return; }
    if ((Button == TEXT("Change") && Story.CanChange()) || (Button == TEXT("Replay") && Story.CanWatch()))
    {
        Sent = 0;
        bSaved = false;
        if (Button == TEXT("Change")) Story.Change();
        else Story.Watch();
    }
    else if (Button == TEXT("Skip") && Player.CanSkip()) Player.Skip();
    else if (Button == TEXT("Next") && !Player.Waiting() && !Player.Ended()) Story.Next();
    else if (Button == TEXT("Mark") && Player.Waiting()) { ReturnToMark(); return; }
    else if (Button == TEXT("Left") || Button == TEXT("Right"))
    {
        if (!Story.Choose(Button == TEXT("Left") ? GameBrainStory::Route::Left : GameBrainStory::Route::Right)) return;
    }
    else return;
    Remainder = 0;
    ShowFrame();
}

void AGameBrainStoryStage::ReturnToMark()
{
    const auto& Script = Scripts[Story.Slot];
    Walker = Script.Control.Eye;
    Walker.Z = 91;
    Gaze = Script.Control.Aim;
    View->SetWorldLocationAndRotation(Walker + FVector(0, 0, 69), Gaze);
}

void AGameBrainStoryStage::Move(FVector Delta)
{
    // Only the invisible closed proxies block this channel. Query their exact triangles.
    const FCollisionQueryParams Query(SCENE_QUERY_STAT(StoryWalk), true, this);
    const FCollisionShape Capsule = FCollisionShape::MakeCapsule(28, 90);
    for (int Pass = 0; Pass < 2 && !Delta.IsNearlyZero(); ++Pass)
    {
        if (Scripts[Story.Slot].Coast) Delta.X = FMath::Min(Delta.X, 1350.0 - Walker.X);
        FHitResult Hit;
        if (!GetWorld()->SweepSingleByChannel(Hit, Walker, Walker + Delta, FQuat::Identity, ECC_Visibility, Capsule, Query))
        {
            Walker += Delta;
            break;
        }
        if (Hit.bStartPenetrating) break;
        Walker += Delta * Hit.Time;
        Delta = FVector::VectorPlaneProject(Delta * (1 - Hit.Time), Hit.Normal);
        Delta.Z = 0;
    }
}

void AGameBrainStoryStage::Walk(APlayerController& PC, float Delta)
{
    const auto& Script = Scripts[Story.Slot];
    if (PC.WasInputKeyJustPressed(EKeys::R)) { ReturnToMark(); return; }
    if (PC.WasInputKeyJustPressed(EKeys::One)) { Action(TEXT("Left")); return; }
    if (PC.WasInputKeyJustPressed(EKeys::Two)) { Action(TEXT("Right")); return; }
    if (PC.WasInputKeyJustPressed(EKeys::Enter))
    {
        if (FVector::Dist2D(Walker, Script.LeftTrack.Last().Eye) <= 65) { Action(TEXT("Left")); return; }
        if (FVector::Dist2D(Walker, Script.RightTrack.Last().Eye) <= 65) { Action(TEXT("Right")); return; }
    }
    const auto Axis = [&](const FKey& Plus, const FKey& Minus)
    {
        return int(PC.IsInputKeyDown(Plus)) - int(PC.IsInputKeyDown(Minus));
    };
    Gaze.Yaw += Axis(EKeys::E, EKeys::Q) * 95 * Delta;
    Gaze.Pitch = FMath::Clamp(Gaze.Pitch + Axis(EKeys::Up, EKeys::Down) * 80 * Delta, -78., 78.);
    if (PC.IsInputKeyDown(EKeys::RightMouseButton))
    {
        float X, Y;
        PC.GetInputMouseDelta(X, Y);
        Gaze.Yaw += X * .24;
        Gaze.Pitch = FMath::Clamp(Gaze.Pitch + Y * .24, -78., 78.);
    }
    const FVector Wish(Axis(EKeys::W, EKeys::S), Axis(EKeys::D, EKeys::A), 0);
    Move(FRotator(0, Gaze.Yaw, 0).RotateVector(Wish.GetSafeNormal()) * (340 * Delta));
    View->SetWorldLocationAndRotation(Walker + FVector(0, 0, 69), Gaze);
}

void AGameBrainStoryStage::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    APlayerController* PC = GetWorld()->GetFirstPlayerController();
    if (!PC || !bReady) return;
    if (PC != OwnerPC.Get())
    {
        OwnerPC = PC;
        PC->SetShowMouseCursor(true);
        PC->SetInputMode(FInputModeGameAndUI().SetHideCursorDuringCapture(false));
        PC->SetViewTarget(this);
        return;
    }
    if (PC->WasInputKeyJustPressed(EKeys::F)) Action(TEXT("Watch"));
    else if (Story.CanChange() && PC->WasInputKeyJustPressed(EKeys::C)) Action(TEXT("Change"));
    else if (Story.CanWatch() && PC->WasInputKeyJustPressed(EKeys::W)) Action(TEXT("Replay"));
    else if (PC->WasInputKeyJustPressed(EKeys::P)) Action(TEXT("Play"));
    else if (PC->WasInputKeyJustPressed(EKeys::K)) Action(TEXT("Skip"));
    else if (PC->WasInputKeyJustPressed(EKeys::N)) Action(TEXT("Next"));
    else if (PC->WasInputKeyJustPressed(EKeys::SpaceBar)) Action(TEXT("Pause"));
    else if (Story.Player.Waiting()) Walk(*PC, FMath::Min(.08f, DeltaSeconds));
    else if (Story.Player.IsRunning())
    {
        Remainder += DeltaSeconds * 24.0;
        const int32 Frames = FMath::FloorToInt(Remainder);
        if (Frames > 0)
        {
            Remainder -= Frames;
            Story.Advance(Frames);
            ShowFrame();
        }
    }
}
