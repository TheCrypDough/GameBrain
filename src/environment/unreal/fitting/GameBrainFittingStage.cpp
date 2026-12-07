#include "GameBrainFittingStage.h"

#include "Camera/CameraComponent.h"
#include "Engine/Canvas.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/PlayerController.h"
#include "HAL/FileManager.h"
#include "InputCoreTypes.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Misc/SecureHash.h"
#if WITH_EDITOR
#include "AssetCompilingManager.h"
#include "StaticMeshResources.h"
#endif

namespace
{
using GameBrainFitting::Vector;
FVector ToUnreal(Vector V, double Scale = 100) { return FVector(-V.z, V.x, V.y) * Scale; }
Vector FromUnreal(FVector V) { return {V.Y, V.Z, -V.X}; }

bool LoadModel(GameBrainFitting::Model& Model, FString* Fingerprint = nullptr)
{
    const FString Data = FPaths::ProjectContentDir() / TEXT("GameBrainData");
    const FString FittingPath = Data / TEXT("Fitting.bin"), MotionPath = Data / TEXT("BodyMotion.bin");
    const int64 FittingSize = IFileManager::Get().FileSize(*FittingPath), MotionSize = IFileManager::Get().FileSize(*MotionPath);
    if (FittingSize <= 0 || FittingSize > 4 * 1024 * 1024 || MotionSize <= 0 || MotionSize > 6 * 1024 * 1024) return false;
    TArray<uint8> Fitting, Motion;
    if (!FFileHelper::LoadFileToArray(Fitting, *FittingPath) || !FFileHelper::LoadFileToArray(Motion, *MotionPath) ||
        !GameBrainFitting::readModel({Fitting.GetData(), static_cast<std::size_t>(Fitting.Num())},
            {Motion.GetData(), static_cast<std::size_t>(Motion.Num())}, Model)) return false;
    if (Fingerprint)
    {
        *Fingerprint = FMD5::HashBytes(Fitting.GetData(), static_cast<uint64>(Fitting.Num()));
        if (Model.mount.enabled)
        {
            *Fingerprint += TEXT(":");
            *Fingerprint += FMD5::HashBytes(Motion.GetData(), static_cast<uint64>(Motion.Num()));
        }
    }
    return true;
}

#if WITH_EDITOR
constexpr double VertexTolerance = .00003;

FIntVector Cell(Vector V)
{
    return FIntVector(FMath::FloorToInt(V.x / VertexTolerance), FMath::FloorToInt(V.y / VertexTolerance),
        FMath::FloorToInt(V.z / VertexTolerance));
}

int32 FindVertex(Vector Point, const std::vector<Vector>& Reference, const TMap<FIntVector, TArray<int32>>& Grid)
{
    const FIntVector Key = Cell(Point);
    double Minimum = VertexTolerance * VertexTolerance;
    int32 Match = INDEX_NONE;
    for (int32 X = -1; X <= 1; X++) for (int32 Y = -1; Y <= 1; Y++) for (int32 Z = -1; Z <= 1; Z++)
        if (const auto* Options = Grid.Find(Key + FIntVector(X, Y, Z)))
            for (int32 Index : *Options)
            {
                const double Distance = (Reference[Index] - Point).squared();
                if (Distance < Minimum) { Minimum = Distance; Match = Index; }
            }
    return Match;
}
#endif
}

AGameBrainFittingMode::AGameBrainFittingMode()
{
    DefaultPawnClass = nullptr;
    HUDClass = AGameBrainFittingHUD::StaticClass();
}

void AGameBrainFittingHUD::DrawHUD()
{
    Super::DrawHUD();
    if (GetWorld() == nullptr || Canvas == nullptr) return;
    for (TActorIterator<AGameBrainFittingStage> It(GetWorld()); It; ++It)
    {
        const auto& Stage = **It;
        if (!Stage.bPreviewControls) continue;
        DrawText(Stage.Status, FLinearColor::White, 22, 22);
        DrawText(TEXT("1 / 2 Wind    3 / 4 Rain    Q / E View    Space Body motion    P Proxy    R Reset    C Credits"),
            FLinearColor::White, 22, 52);
        if (Stage.bShowCredits) DrawText(Stage.SourceCredit, FLinearColor::White, 22, 80);
        break;
    }
}

AGameBrainFittingStage::AGameBrainFittingStage()
{
    PrimaryActorTick.bCanEverTick = true;
    Cloth = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("LiveGarment"));
    Proxy = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("SampledBody"));
    View = CreateDefaultSubobject<UCameraComponent>(TEXT("FittingCamera"));
    SetRootComponent(Cloth);
    Proxy->SetupAttachment(Cloth);
    View->SetupAttachment(Cloth);
    View->SetFieldOfView(42);
    Cloth->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Proxy->SetCollisionEnabled(ECollisionEnabled::NoCollision);
}

bool AGameBrainFittingStage::PrepareGarment(UStaticMesh* Surface, UStaticMesh* AxisProbe)
{
#if WITH_EDITOR
    GameBrainFitting::ImportBasis Basis;
    GameBrainFitting::Model Model;
    FString Fingerprint;
    if (!Surface || !AxisProbe || !LoadModel(Model, &Fingerprint)) return false;
    UObject* Imports[] = {Surface, AxisProbe};
    FAssetCompilingManager::Get().FinishCompilationForObjects(Imports);
    if (!Surface->GetRenderData() || Surface->GetRenderData()->LODResources.Num() == 0) return false;
    const auto Probe = AxisProbe->GetBoundingBox();
    const auto Origin = Probe.GetCenter(), Extent = Probe.GetExtent();
    if (!GameBrainFitting::calibrateProbe({Origin.X, Origin.Y, Origin.Z}, {Extent.X, Extent.Y, Extent.Z}, Basis)) return false;
    const auto& LOD = Surface->GetRenderData()->LODResources[0];
    const auto& Position = LOD.VertexBuffers.PositionVertexBuffer;
    const auto& Vertex = LOD.VertexBuffers.StaticMeshVertexBuffer;
    const auto& Color = LOD.VertexBuffers.ColorVertexBuffer;
    const auto Indices = LOD.IndexBuffer.GetArrayView();
    if (Position.GetNumVertices() == 0 || Position.GetNumVertices() > 240000 || Indices.Num() == 0)
        return false;
    TMap<FIntVector, TArray<int32>> Grid;
    for (int32 I = 0; I < static_cast<int32>(Model.rest.size()); I++) Grid.FindOrAdd(Cell(Model.rest[I])).Add(I);
    TArray<FGameBrainFittingSurface> Prepared;
    for (const auto& Source : LOD.Sections)
    {
        if (Source.NumTriangles == 0) continue;
        if (static_cast<uint64>(Source.FirstIndex) + static_cast<uint64>(Source.NumTriangles) * 3 > static_cast<uint64>(Indices.Num()))
            return false;
        auto& Output = Prepared.AddDefaulted_GetRef();
        Output.Material = Surface->GetMaterial(Source.MaterialIndex);
        TMap<uint32, int32> Renumber;
        TArray<FVector2D>* UV[] = {&Output.UV0, &Output.UV1, &Output.UV2, &Output.UV3};
        for (uint32 I = 0; I < Source.NumTriangles * 3; I++)
        {
            const uint32 Index = Indices[Source.FirstIndex + I];
            if (Index >= Position.GetNumVertices()) return false;
            if (const int32* Existing = Renumber.Find(Index)) { Output.Triangles.Add(*Existing); continue; }
            const auto Imported = Position.VertexPosition(Index);
            const int32 Match = FindVertex(Basis.decode({Imported.X, Imported.Y, Imported.Z}, .01), Model.rest, Grid);
            if (Match == INDEX_NONE) return false;
            const int32 Local = Output.Bindings.Add(Match);
            Renumber.Add(Index, Local);
            Output.Triangles.Add(Local);
            for (uint32 Channel = 0; Channel < FMath::Min<uint32>(Vertex.GetNumTexCoords(), 4); Channel++)
            {
                const auto Coordinate = Vertex.GetVertexUV(Index, Channel);
                UV[Channel]->Add(FVector2D(Coordinate.X, Coordinate.Y));
            }
            Output.Colors.Add(Color.GetNumVertices() == Position.GetNumVertices()
                ? Color.VertexColor(Index).ReinterpretAsLinear() : FLinearColor::White);
            const auto X = Vertex.VertexTangentX(Index);
            const auto Y = Vertex.VertexTangentY(Index);
            const auto Z = Vertex.VertexTangentZ(Index);
            const FVector Tangent = ToUnreal(Basis.decode({X.X, X.Y, X.Z}, 1), 1);
            const FVector Bitangent = ToUnreal(Basis.decode({Y.X, Y.Y, Y.Z}, 1), 1);
            const FVector Normal = ToUnreal(Basis.decode({Z.X, Z.Y, Z.Z}, 1), 1);
            Output.Tangent.Add(Tangent);
            Output.FlipTangent.Add(FVector::DotProduct(FVector::CrossProduct(Normal, Tangent), Bitangent) < 0);
        }
        if (Basis.flipWinding()) for (int32 I = 0; I < Output.Triangles.Num(); I += 3) Swap(Output.Triangles[I + 1], Output.Triangles[I + 2]);
    }
    if (Prepared.IsEmpty()) return false;
    Modify();
    Sections = MoveTemp(Prepared);
    PreparedModelFingerprint = MoveTemp(Fingerprint);
    return true;
#else
    (void)Surface;
    (void)AxisProbe;
    return false;
#endif
}

bool AGameBrainFittingStage::HasPreparedGarment() const
{
    GameBrainFitting::Model Model;
    FString Fingerprint;
    return !Sections.IsEmpty() && LoadModel(Model, &Fingerprint) && Fingerprint == PreparedModelFingerprint;
}

bool AGameBrainFittingStage::HasPreparedMount() const
{
    GameBrainFitting::Model Model;
    FString Fingerprint;
    return !bPreviewControls && !Sections.IsEmpty() && LoadModel(Model, &Fingerprint) &&
        Model.mount.enabled && Fingerprint == PreparedModelFingerprint;
}

void AGameBrainFittingStage::PlaceOnVessel(const FTransform& Vessel)
{
    const auto& Mount = Solver.data.mount;
    if (!IsMounted()) return;
    SetActorTransform(FTransform(Vessel.GetRotation(), Vessel.TransformPositionNoScale(ToUnreal(Mount.origin)), FVector(Mount.scale)));
}

void AGameBrainFittingStage::BeginPlay()
{
    Super::BeginPlay();
    GameBrainFitting::Model Model;
    FString Fingerprint;
    if (Sections.IsEmpty() || !LoadModel(Model, &Fingerprint) || Fingerprint != PreparedModelFingerprint || !Solver.setup(std::move(Model)))
    {
        Status = TEXT("The pinned garment fitting could not open.");
        UE_LOG(LogTemp, Error, TEXT("GameBrain fitting has invalid data or no assembled surfaces."));
        return;
    }
    for (const auto& Section : Sections) for (const int32 Index : Section.Bindings)
        if (Index < 0 || static_cast<std::size_t>(Index) >= Solver.points.size())
        {
            Status = TEXT("The saved surface no longer matches the fitting.");
            UE_LOG(LogTemp, Error, TEXT("GameBrain fitting surface has an invalid cloth binding."));
            return;
        }
    FBox Box(ForceInit);
    for (const auto& Point : Solver.points) Box += ToUnreal(Point);
    for (const auto& Point : Solver.data.motion) Box += ToUnreal(Point);
    Centre = Box.GetCenter();
    Radius = FMath::Max(10., Box.GetExtent().Size());
    FrameView();
    Paint(true);
    bReady = true;
    UE_LOG(LogTemp, Display, TEXT("GameBrain Unreal live garment ready."));
}

void AGameBrainFittingStage::AdvanceFitting(float Seconds, FVector WindMetersPerSecond, FVector GravityMetersPerSecondSquared,
    float RainMillimetersPerHour)
{
    if (!bReady || !FMath::IsFinite(Seconds) || !FMath::IsFinite(RainMillimetersPerHour) ||
        WindMetersPerSecond.ContainsNaN() || GravityMetersPerSecondSquared.ContainsNaN()) return;
    const auto Frame = GetActorTransform();
    if (Solver.advance(Seconds, FromUnreal(Frame.InverseTransformVectorNoScale(WindMetersPerSecond)),
        FromUnreal(Frame.InverseTransformVectorNoScale(GravityMetersPerSecondSquared)), RainMillimetersPerHour)) Paint(false);
}

void AGameBrainFittingStage::ResetFitting()
{
    if (!bReady) return;
    Solver.reset(Rain);
    Paint(false);
}

void AGameBrainFittingStage::FrameView()
{
    const double Angle = FMath::DegreesToRadians(Orbit);
    const FVector Offset(-FMath::Cos(Angle), FMath::Sin(Angle), .24);
    const FVector Point = Centre + Offset * (Radius * 3.6);
    View->SetRelativeLocationAndRotation(Point, (Centre - Point).Rotation());
}

void AGameBrainFittingStage::Paint(bool bCreate)
{
    GameBrainFitting::normals(Solver.points, Solver.data.triangles, ClothNormals);
    for (int32 Index = 0; Index < Sections.Num(); Index++)
    {
        const auto& Section = Sections[Index];
        TArray<FVector> Position, Normal;
        TArray<FProcMeshTangent> Tangents;
        Position.Reserve(Section.Bindings.Num());
        Normal.Reserve(Section.Bindings.Num());
        Tangents.Reserve(Section.Bindings.Num());
        for (int32 I = 0; I < Section.Bindings.Num(); I++)
        {
            const auto Vertex = Section.Bindings[I];
            const FVector N = ToUnreal(ClothNormals[Vertex].unit(), 1);
            const FVector T = Section.Tangent[I];
            Position.Add(ToUnreal(Solver.points[Vertex]));
            Normal.Add(N);
            Tangents.Emplace((T - N * FVector::DotProduct(T, N)).GetSafeNormal(), Section.FlipTangent[I]);
        }
        if (bCreate)
        {
            Cloth->CreateMeshSection_LinearColor(Index, Position, Section.Triangles, Normal, Section.UV0, Section.UV1,
                Section.UV2, Section.UV3, Section.Colors, Tangents, false, false);
            if (Section.Material) Cloth->SetMaterial(Index, Section.Material);
        }
        else Cloth->UpdateMeshSection_LinearColor(Index, Position, Normal, Section.UV0, Section.UV1,
            Section.UV2, Section.UV3, Section.Colors, Tangents, false);
    }
    if (!bShowBody) return;
    GameBrainFitting::normals(Solver.body, Solver.data.body, BodyNormals);
    TArray<FVector> Vertices, Directions;
    Vertices.Reserve(static_cast<int32>(Solver.body.size()));
    Directions.Reserve(Vertices.Max());
    for (std::size_t I = 0; I < Solver.body.size(); I++)
    {
        Vertices.Add(ToUnreal(Solver.body[I]));
        Directions.Add(ToUnreal(BodyNormals[I].unit(), 1));
    }
    if (bCreate)
    {
        TArray<int32> Faces;
        for (const auto& Triangle : Solver.data.body)
        {
            const auto [A, B, C] = Triangle.vertices;
            Faces.Add(static_cast<int32>(A)); Faces.Add(static_cast<int32>(C)); Faces.Add(static_cast<int32>(B));
        }
        Proxy->CreateMeshSection(0, Vertices, Faces, Directions, {}, {}, {}, false);
    }
    else Proxy->UpdateMeshSection(0, Vertices, Directions, {}, {}, {});
}

void AGameBrainFittingStage::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    if (!bReady || !bPreviewControls) return;
    if (auto* Controller = GetWorld()->GetFirstPlayerController())
    {
        if (!bViewAssigned) { Controller->SetViewTarget(this); bViewAssigned = true; }
        if (Controller->WasInputKeyJustPressed(EKeys::One)) Wind = FMath::Max(0.f, Wind - 1);
        if (Controller->WasInputKeyJustPressed(EKeys::Two)) Wind = FMath::Min(18.f, Wind + 1);
        if (Controller->WasInputKeyJustPressed(EKeys::Three)) Rain = FMath::Max(0.f, Rain - 4);
        if (Controller->WasInputKeyJustPressed(EKeys::Four)) Rain = FMath::Min(62.f, Rain + 4);
        if (Controller->IsInputKeyDown(EKeys::Q) || Controller->IsInputKeyDown(EKeys::E))
        {
            Orbit += (Controller->IsInputKeyDown(EKeys::E) ? 1 : -1) * DeltaSeconds * 80;
            FrameView();
        }
        if (Controller->WasInputKeyJustPressed(EKeys::SpaceBar)) Solver.bodyMoving = !Solver.bodyMoving;
        if (Controller->WasInputKeyJustPressed(EKeys::P)) { bShowBody = !bShowBody; Proxy->SetVisibility(bShowBody); }
        if (Controller->WasInputKeyJustPressed(EKeys::C)) bShowCredits = !bShowCredits;
        if (Controller->WasInputKeyJustPressed(EKeys::R)) ResetFitting();
    }
    AdvanceFitting(DeltaSeconds, GetActorTransform().TransformVectorNoScale(FVector(-Wind * .18, Wind, 0)),
        FVector(0, 0, -9.81), Rain);
    Status = FString::Printf(TEXT("Live garment fitting   |   %d attachments   |   Wind %.0f m/s   |   Rain %.0f mm/h"),
        static_cast<int32>(Solver.data.anchors.size()), Wind, Rain);
}

#if WITH_DEV_AUTOMATION_TESTS
#include "Misc/AutomationTest.h"

IMPLEMENT_SIMPLE_AUTOMATION_TEST(FGameBrainFittingSamples, "GameBrain.Fitting.PinnedSamples",
    EAutomationTestFlags::EditorContext | EAutomationTestFlags::ProductFilter)

bool FGameBrainFittingSamples::RunTest(const FString& Parameters)
{
    GameBrainFitting::Model Model;
    if (!TestTrue(TEXT("The pinned fitting and body samples can be opened"), LoadModel(Model))) return false;
    GameBrainFitting::Solver Dry, Storm;
    if (!TestTrue(TEXT("Both fitting solvers initialize"), Dry.setup(Model) && Storm.setup(std::move(Model)))) return false;
    const auto Pin = Dry.data.anchors[0].point;
    const auto Start = Dry.points[Pin];
    for (int Step = 0; Step < 36; ++Step)
    {
        Dry.advance(Dry.Step, {}, {0, -9.81, 0}, 0);
        Storm.advance(Storm.Step, {17, 0, 3}, {0, -9.81, 0}, 62);
    }
    TestTrue(TEXT("Weather does not move a body attachment away from its target"),
        (Dry.points[Pin] - Storm.points[Pin]).length() < .00001);
    TestTrue(TEXT("Rain increases cloth wetness"), Storm.wetness > .1);
    Storm.reset();
    TestTrue(TEXT("Reset restores the first attachment pose"), (Storm.points[Pin] - Start).length() < .00001);
    return true;
}
#endif
