#include "GameBrainStage.h"
#include "GameBrainFittingStage.h"
#include "Camera/CameraComponent.h"
#include "CollisionQueryParams.h"
#include "Components/DirectionalLightComponent.h"
#include "Components/ExponentialHeightFogComponent.h"
#include "Components/InstancedStaticMeshComponent.h"
#include "Components/StaticMeshComponent.h"
#include "Dom/JsonObject.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"
#include "Engine/World.h"
#include "EngineUtils.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Modules/ModuleManager.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"
#include "Sound/SoundAttenuation.h"
#include "Sound/SoundBase.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, GameBrainEnvironment, "GameBrainEnvironment");

namespace
{
constexpr double Cm = 100;
constexpr int32 DropCount = 400;
using GameBrainWeather::State;

FVector WorldPoint(double East, double North, double Up)
{
    return FVector(North, East, Up) * Cm;
}

FString DataFile(const TCHAR* Name)
{
    return FPaths::Combine(FPaths::ProjectContentDir(), TEXT("GameBrainData"), Name);
}

TSharedPtr<FJsonObject> ReadObject(const TCHAR* Name)
{
    FString Text;
    TSharedPtr<FJsonObject> Value;
    if (FFileHelper::LoadFileToString(Text, *DataFile(Name)))
        FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Value);
    return Value;
}

double Number(const FJsonObject& Row, const TCHAR* Field, double Default = 0)
{
    double Value;
    return Row.TryGetNumberField(Field, Value) && FMath::IsFinite(Value) ? Value : Default;
}

bool LoadField(const TCHAR* Name, int32 Count, std::vector<float>& Out)
{
    TArray<uint8> Bytes;
    if (!FFileHelper::LoadFileToArray(Bytes, *DataFile(Name)) || Bytes.Num() != Count * 4) return false;
    Out.resize(Count);
    for (int32 I = 0; I < Count; ++I)
    {
        const uint8* At = Bytes.GetData() + I * 4;
        const uint32 Bits = uint32(At[0]) | (uint32(At[1]) << 8) | (uint32(At[2]) << 16) | (uint32(At[3]) << 24);
        FMemory::Memcpy(&Out[I], &Bits, sizeof(float));
        if (!FMath::IsFinite(Out[I])) return false;
    }
    return true;
}

double Button(APlayerController& Controller, const FKey& Key)
{
    return Controller.IsInputKeyDown(Key) ? 1.0 : 0.0;
}

double Wrap(double Value)
{
    return Value - FMath::FloorToDouble(Value);
}
}

AGameBrainExplorer::AGameBrainExplorer()
{
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("View pivot")));
    View = CreateDefaultSubobject<UCameraComponent>(TEXT("Camera"));
    View->SetupAttachment(GetRootComponent());
    View->SetRelativeRotation(FRotator(-15, 0, 0));
    View->SetFieldOfView(78);
}

AGameBrainEnvironmentMode::AGameBrainEnvironmentMode()
{
    DefaultPawnClass = AGameBrainExplorer::StaticClass();
    HUDClass = AGameBrainEnvironmentHUD::StaticClass();
}

void AGameBrainEnvironmentHUD::DrawHUD()
{
    Super::DrawHUD();
    if (!Canvas || !GEngine) return;
    for (TActorIterator<AGameBrainStage> Stage(GetWorld()); Stage; ++Stage)
    {
        if (DrawFlight(*Stage) || DrawRescue(*Stage)) break;
        const FString Controls = Stage->bFlying
            ? TEXT("WASD move  •  arrows look  •  E/Q climb/descend  •  F water view  •  R restart")
            : Stage->FittingStatus.IsEmpty() ? TEXT("WASD steer  •  arrows look  •  F fly  •  R restart")
            : TEXT("WASD steer  •  left/right turn  •  F fly  •  R restart");
        DrawRect(FLinearColor(.012, .028, .04, .82), 14, 14, 500, Stage->FittingStatus.IsEmpty() ? 65 : 87);
        DrawText(Stage->Conditions, FLinearColor::White, 24, 24, GEngine->GetSmallFont());
        DrawText(Controls, FLinearColor(.78, .9, 1), 24, 46, GEngine->GetSmallFont());
        if (!Stage->FittingStatus.IsEmpty())
            DrawText(Stage->FittingStatus, FLinearColor(.78, .9, 1), 24, 68, GEngine->GetSmallFont());
        if (!Stage->SourceCredit.IsEmpty())
            DrawText(Stage->SourceCredit, FLinearColor::White, 22, Canvas->ClipY - 52, GEngine->GetSmallFont());
        break;
    }
}

AGameBrainStage::AGameBrainStage()
{
    PrimaryActorTick.bCanEverTick = true;
    SetRootComponent(CreateDefaultSubobject<USceneComponent>(TEXT("Launch frame")));

    WaterMesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Nearshore surface"));
    WaterMesh->SetupAttachment(GetRootComponent());
    WaterMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    WaterMesh->SetCastShadow(false);
    RainMesh = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Rain"));
    RainMesh->SetupAttachment(GetRootComponent());
    RainMesh->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    RainMesh->SetCastShadow(false);
    Aircraft = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Courier"));
    Beacon = CreateDefaultSubobject<UProceduralMeshComponent>(TEXT("Beacon"));
    for (auto* Part : { Aircraft.Get(), Beacon.Get() })
    {
        Part->SetupAttachment(GetRootComponent());
        Part->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        Part->SetCastShadow(false);
    }

    Buoy = CreateDefaultSubobject<UStaticMeshComponent>(TEXT("Fitted operator deck"));
    Buoy->SetupAttachment(GetRootComponent());
    Buoy->SetMobility(EComponentMobility::Movable);
    Buoy->SetCollisionEnabled(ECollisionEnabled::NoCollision);

    Trunks = CreateDefaultSubobject<UInstancedStaticMeshComponent>(TEXT("Trunks"));
    Trunks->SetupAttachment(GetRootComponent());
    Trunks->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Crowns = CreateDefaultSubobject<UInstancedStaticMeshComponent>(TEXT("Crowns and reeds"));
    Crowns->SetupAttachment(GetRootComponent());
    Crowns->SetCollisionEnabled(ECollisionEnabled::NoCollision);
    Crowns->SetMobility(EComponentMobility::Movable);
    for (const TCHAR* Label : { TEXT("Taxi"), TEXT("Van"), TEXT("Coupe") })
    {
        auto* Batch = CreateDefaultSubobject<UInstancedStaticMeshComponent>(FName(Label));
        Batch->SetupAttachment(GetRootComponent());
        Batch->SetMobility(EComponentMobility::Movable);
        Batch->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        TrafficBatches.Add(Batch);
    }

    Sun = CreateDefaultSubobject<UDirectionalLightComponent>(TEXT("Storm sun"));
    Sun->SetupAttachment(GetRootComponent());
    Sun->SetRelativeRotation(FRotator(-33, -45, 0));
    Sun->SetMobility(EComponentMobility::Movable);
    Sun->SetAtmosphereSunLight(true);
    Fog = CreateDefaultSubobject<UExponentialHeightFogComponent>(TEXT("Visibility"));
    Fog->SetupAttachment(GetRootComponent());
    Fog->SetMobility(EComponentMobility::Movable);
    Fog->SetVolumetricFog(true);
}

void AGameBrainStage::SetPlantAssets(UStaticMesh* Trunk, UStaticMesh* Crown, UMaterialInterface* Wood, UMaterialInterface* Leaves)
{
    Trunks->SetStaticMesh(Trunk);
    Trunks->SetMaterial(0, Wood);
    Crowns->SetStaticMesh(Crown);
    Crowns->SetMaterial(0, Leaves);
}

void AGameBrainStage::AddPlant(int32 Kind, double EastValue, double NorthValue, double Ground, double Height, double Yaw)
{
    const bool Tree = Kind <= 1;
    const double Radius = Height * (Tree ? (Kind == 1 ? .47 : .32) : Kind == 2 ? .68 : .075);
    const FRotator Rotation(0, FMath::RadiansToDegrees(Yaw), 0);
    if (Tree)
    {
        const FVector At = WorldPoint(EastValue, NorthValue, Ground + Height * .28);
        Trunks->AddInstance(FTransform(Rotation, At, FVector(.085 * Height, .085 * Height, .56 * Height)));
    }
    const double CrownHeight = Height * (Tree ? .68 : 1);
    const FVector At = WorldPoint(EastValue, NorthValue, Ground + Height - CrownHeight * .5);
    Crowns->AddInstance(FTransform(Rotation, At, FVector(Radius, Radius, CrownHeight)));
}

void AGameBrainStage::SetFittedOperator(AGameBrainFittingStage* Operator, UStaticMesh* Hull, UMaterialInterface* Material)
{
    Modify();
    Buoy->Modify();
    FittedOperator = Operator;
    Buoy->SetStaticMesh(Hull);
    Buoy->SetMaterial(0, Material);
    Buoy->SetRelativeLocation(FVector(0, 0, 5.75));
    Buoy->SetRelativeScale3D(FVector(1.8, 1.3, .595));
}

bool AGameBrainStage::HasFittedOperator() const
{
    return IsValid(FittedOperator) && FittedOperator->HasPreparedMount() && Buoy->GetStaticMesh();
}

void AGameBrainStage::SetTrafficAssets(UStaticMesh* Taxi, UStaticMesh* Van, UStaticMesh* Coupe,
    double ImportedYaw, FVector ImportedScale)
{
    TrafficBatches[0]->SetStaticMesh(Taxi);
    TrafficBatches[1]->SetStaticMesh(Van);
    TrafficBatches[2]->SetStaticMesh(Coupe);
    TrafficYaw = ImportedYaw;
    TrafficScale = ImportedScale;
}

void AGameBrainStage::UpdateTraffic(double Elapsed)
{
    if (Routes.empty()) return;
    double Time = GameBrainTraffic::clock(Profile, Elapsed);
    // Imported +Z faces south in the calibrated world. Rotate to north before following the road.
    FQuat Facing = FRotator(0, TrafficYaw + 180, 0).Quaternion();
    int32 Index = 0;
    for (const auto& Route : Routes)
    {
        auto Position = [&Route](double T)
        {
            auto P = Route.sample(T);
            return WorldPoint(P[0], -P[2], P[1]);
        };
        for (int32 I = 0; I < CarsPerRoute; ++I, ++Index)
        {
            double T = Time + (Route.phase + double(I) / CarsPerRoute) * Route.period();
            FQuat Rotation = (Position(T + .1) - Position(T - .1)).Rotation().Quaternion() * Facing;
            FTransform Pose(Rotation, Position(T), TrafficScale);
            auto* Batch = TrafficBatches[Index % 3].Get();
            if (Batch->GetInstanceCount() <= Index / 3) Batch->AddInstance(Pose);
            else Batch->UpdateInstanceTransform(Index / 3, Pose, false, true, true);
        }
    }
}

bool AGameBrainStage::LoadTimeline()
{
    const auto Data = ReadObject(TEXT("environment.json"));
    const auto Layout = ReadObject(TEXT("scene.json"));
    if (!Data || !Layout || Number(*Data, TEXT("schema")) != 1) return false;
    const TArray<TSharedPtr<FJsonValue>>* Keys;
    if (!Data->TryGetArrayField(TEXT("keyframes"), Keys) || Keys->Num() < 2 || Keys->Num() > 48) return false;
    Profile.seed = static_cast<int>(FMath::Clamp(Number(*Data, TEXT("seed")), 0.0, 2147483647.0));
    Profile.waterLevel = Number(*Data, TEXT("waterLevel"));
    auto ReadFrames = [](const TArray<TSharedPtr<FJsonValue>>& Rows, std::vector<GameBrainWeather::Frame>& Frames)
    {
        for (const auto& Key : Rows)
        {
            if (!Key || Key->Type != EJson::Object) return false;
            const FJsonObject& V = *Key->AsObject();
            const double At = Number(V, TEXT("at"), -1);
            if (Frames.empty() ? At != 0 : At <= Frames.back().at) return false;
            Frames.push_back({ At, Number(V, TEXT("windEast")), Number(V, TEXT("windNorth")), Number(V, TEXT("gust")),
                Number(V, TEXT("rain")), Number(V, TEXT("visibility"), 1000), Number(V, TEXT("waveHeight")),
                Number(V, TEXT("currentEast")), Number(V, TEXT("currentNorth")) });
        }
        return true;
    };
    if (!ReadFrames(*Keys, Profile.frames)) return false;
    const TSharedPtr<FJsonObject>* Traffic;
    if (Layout->TryGetObjectField(TEXT("traffic"), Traffic))
    {
        const TArray<TSharedPtr<FJsonValue>>* Loops;
        CarsPerRoute = int32(Number(**Traffic, TEXT("perRoute")));
        if ((CarsPerRoute != 2 && CarsPerRoute != 6) || TrafficBatches.Num() != 3 ||
            !(*Traffic)->TryGetArrayField(TEXT("routes"), Loops) || Loops->Num() < 1 || Loops->Num() > 24) return false;
        for (const auto& Batch : TrafficBatches) if (!Batch || !Batch->GetStaticMesh()) return false;
        for (const auto& Entry : *Loops)
        {
            const TArray<TSharedPtr<FJsonValue>>* Samples;
            if (Entry->Type != EJson::Object || !Entry->AsObject()->TryGetArrayField(TEXT("points"), Samples)
                || Samples->Num() < 8 || Samples->Num() > 1280 || Samples->Num() % 4 != 0) return false;
            auto& Route = Routes.emplace_back();
            Route.phase = Number(*Entry->AsObject(), TEXT("phase"));
            for (const auto& Sample : *Samples) Route.points.push_back(Sample->AsNumber());
            if (Route.points[0] != 0) return false;
            for (size_t I = 4; I < Route.points.size(); I += 4)
                if (!(Route.points[I] > Route.points[I - 4])) return false;
        }
    }
    const TSharedPtr<FJsonObject>* Flight;
    if (Layout->TryGetObjectField(TEXT("flight"), Flight))
    {
        const auto& F = **Flight;
        const TArray<TSharedPtr<FJsonValue>> *Gates, *Alternate;
        if (!F.TryGetStringField(TEXT("title"), CourseTitle) ||
            !F.TryGetArrayField(TEXT("gates"), Gates) || Gates->Num() < 2 || Gates->Num() > 16 ||
            !F.TryGetArrayField(TEXT("alternate"), Alternate)) return false;
        if (!Alternate->IsEmpty() && (Alternate->Num() < 2 || Alternate->Num() > 48 || !ReadFrames(*Alternate, OtherFrames)
            || OtherFrames.back().at != Profile.frames.back().at)) return false;
        Course.seconds = Number(F, TEXT("seconds"));
        Course.speed = Number(F, TEXT("speed"));
        Course.radius = Number(F, TEXT("radius"));
        Course.low = { Number(F, TEXT("west")), Number(F, TEXT("south")) };
        Course.high = { Number(F, TEXT("east")), Number(F, TEXT("north")) };
        if (Course.seconds <= 0 || Course.speed <= 0 || Course.radius <= 0 ||
            Course.high.east <= Course.low.east || Course.high.north <= Course.low.north) return false;
        for (const auto& Gate : *Gates)
        {
            if (!Gate || Gate->Type != EJson::Object) return false;
            Course.gates.push_back({ Number(*Gate->AsObject(), TEXT("east")), Number(*Gate->AsObject(), TEXT("north")) });
        }
    }
    const TSharedPtr<FJsonObject>* Storm;
    if (Data->TryGetObjectField(TEXT("storm"), Storm))
    {
        Profile.stormBase = Number(**Storm, TEXT("base"));
        Profile.stormDepth = Number(**Storm, TEXT("depth"));
        Profile.clearCoverage = Number(**Storm, TEXT("clearCoverage"));
        (*Storm)->TryGetBoolField(TEXT("thunder"), Profile.thunder);
    }
    Width = FMath::Clamp(Number(*Layout, TEXT("waterWidth")), 24.0, 512.0);
    Length = FMath::Clamp(Number(*Layout, TEXT("waterLength")), 24.0, 512.0);
    West = Number(*Layout, TEXT("west"), -Width / 2);
    East = Number(*Layout, TEXT("right"), Width / 2);
    South = Number(*Layout, TEXT("south"), -Length / 2);
    North = Number(*Layout, TEXT("top"), Length / 2);
    Highest = Number(*Layout, TEXT("highest"));
    OriginEast = Number(*Layout, TEXT("east"));
    OriginNorth = Number(*Layout, TEXT("north"));
    Waves = GameBrainWeather::waves(Profile.seed, OriginEast, OriginNorth);
    Layout->TryGetBoolField(TEXT("fittedOperator"), bExpectsFitting);
    Coast.samples = static_cast<int32>(FMath::Clamp(Number(*Layout, TEXT("coastalSamples")), 0.0, 129.0));
    Coast.span = Number(*Layout, TEXT("coastalSpan"));
    if (Coast.samples)
    {
        if (!LoadField(TEXT("coastal-waves.bin"), Coast.samples * Coast.samples * 8, Coast.field) || !Coast.valid()) return false;
    }
    const double GridX = Number(*Layout, TEXT("regionalColumns"));
    const double GridY = Number(*Layout, TEXT("regionalRows"));
    if (GridX != 0 || GridY != 0)
    {
        if (GridX < 2 || GridX > 2048 || GridY < 2 || GridY > 2048 || GridX != std::floor(GridX) || GridY != std::floor(GridY))
            return false;
        Basin = { static_cast<int>(GridX), static_cast<int>(GridY), West, South, East, North, {} };
        if (!LoadField(TEXT("regional-water.bin"), Basin.columns * Basin.rows, Basin.depths) ||
            !Basin.valid() || Basin.depth(0, 0) < .69999) return false;
    }
    const TSharedPtr<FJsonObject>* Mission;
    if (Layout->TryGetObjectField(TEXT("rescue"), Mission))
    {
        const auto& R = **Mission;
        auto& Chart = Rescue.chart;
        const TArray<TSharedPtr<FJsonValue>> *Rafts, *Alternate;
        bool Buildings = false;
        if (!Course.gates.empty() || !R.TryGetBoolField(TEXT("moored"), Chart.moored) || Chart.moored != Basin.valid() ||
            !R.TryGetBoolField(TEXT("buildings"), Buildings) || (Buildings && !Chart.moored) ||
            !R.TryGetArrayField(TEXT("rafts"), Rafts) || Rafts->Num() < 1 || Rafts->Num() > 6 ||
            !R.TryGetArrayField(TEXT("alternate"), Alternate)) return false;
        if (!Alternate->IsEmpty() && (Alternate->Num() < 2 || Alternate->Num() > 48 || !ReadFrames(*Alternate, OtherFrames)
            || OtherFrames.back().at != Profile.frames.back().at)) return false;
        Chart.pickupRadius = Number(R, TEXT("pickupRadius"));
        Chart.pickupSpeed = Number(R, TEXT("pickupSpeed"));
        Chart.alongsideSeconds = Number(R, TEXT("alongsideSeconds"));
        if (Chart.pickupRadius < 3 || Chart.pickupRadius > 9 || Chart.pickupSpeed < 1 || Chart.pickupSpeed > 5 ||
            Chart.alongsideSeconds < .25 || Chart.alongsideSeconds > 2) return false;
        for (const auto& Raft : *Rafts)
        {
            double X, Z;
            if (Raft->Type != EJson::Object || !Raft->AsObject()->TryGetNumberField(TEXT("x"), X) ||
                !Raft->AsObject()->TryGetNumberField(TEXT("z"), Z) || std::abs(X) > 180 || std::abs(Z) > 180) return false;
            Chart.rafts.push_back({X, Z});
        }
        if (Chart.moored) Rescue.basin = &Basin;
        if (Buildings)
        {
            TArray<uint8> Mask;
            if (!FFileHelper::LoadFileToArray(Mask, *DataFile(TEXT("rescue-buildings.bin"))) || Mask.Num() != (361 * 361 + 7) / 8) return false;
            Rescue.buildings.assign(Mask.GetData(), Mask.GetData() + Mask.Num());
        }
    }
    if (SourceCredit.IsEmpty())
    {
        Layout->TryGetStringField(TEXT("credit"), SourceCredit);
        FString TerrainCredit;
        if (FFileHelper::LoadFileToString(TerrainCredit, *DataFile(TEXT("terrain-credits.txt"))) && !TerrainCredit.IsEmpty())
            SourceCredit = TerrainCredit.TrimStartAndEnd();
    }
    return true;
}

void AGameBrainStage::BeginPlay()
{
    Super::BeginPlay();
    if (!LoadTimeline())
    {
        Conditions = TEXT("The pinned weather data could not be loaded.");
        UE_LOG(LogTemp, Error, TEXT("GameBrain could not load the pinned environment timeline."));
        SetActorTickEnabled(false);
        return;
    }
    CreateWater();
    CreateRain();
    if (!Course.gates.empty()) BuildFlight();
    if (!Rescue.chart.rafts.empty()) BuildRescue();
    if (bExpectsFitting)
    {
        VesselPosition = WorldPoint(0, 0, Profile.waterLevel + .13);
        if (IsValid(FittedOperator) && !FittedOperator->SourceCredit.IsEmpty())
        {
            if (!SourceCredit.IsEmpty()) SourceCredit += TEXT("\n");
            SourceCredit += FittedOperator->SourceCredit;
        }
    }
    for (int32 I = 0; I < Crowns->GetInstanceCount(); ++I)
    {
        FTransform Pose;
        Crowns->GetInstanceTransform(I, Pose, false);
        CrownRest.Add(Pose);
        const FVector Location = Pose.GetLocation();
        const FIntPoint Cell(FMath::FloorToInt(Location.X / 2500), FMath::FloorToInt(Location.Y / 2500));
        PlantCells.FindOrAdd(Cell).Add(I);
    }
    ThunderAttenuation = NewObject<USoundAttenuation>(this);
    ThunderAttenuation->Attenuation.bSpatialize = true;
    ThunderAttenuation->Attenuation.AttenuationShapeExtents = FVector(45000, 0, 0);
    ThunderAttenuation->Attenuation.FalloffDistance = 170000;
    UE_LOG(LogTemp, Display, TEXT("GameBrain environment playback ready."));
}

void AGameBrainStage::CreateWater()
{
    Columns = FMath::Clamp(FMath::CeilToInt(Width / .69) + 1, 24, 141);
    Rows = FMath::Clamp(FMath::CeilToInt(Length / .69) + 1, 24, 141);
    if (Basin.valid() || !Rescue.chart.rafts.empty()) Columns = Rows = 193;
    TArray<int32> Triangles;
    for (int32 Row = 0; Row < Rows; ++Row)
    {
        for (int32 Column = 0; Column < Columns; ++Column)
        {
            const double U = static_cast<double>(Column) / (Columns - 1) - .5;
            const double V = static_cast<double>(Row) / (Rows - 1) - .5;
            const double X = Basin.valid() ? Basin.axis(U * 2, 0, West, East) : Width * U;
            const double Y = Basin.valid() ? Basin.axis(V * 2, 0, South, North) : Length * V;
            Surface.Add(WorldPoint(X, Y, Profile.waterLevel));
            if (Basin.valid())
            {
                const auto UV = Basin.uv(X, Y);
                WaterUVs.Add(FVector2D(UV.east, UV.north));
            }
            else if (Coast.valid()) WaterBed.push_back(GameBrainWeather::nearshore(Coast, X, Y));
            if (Row + 1 >= Rows || Column + 1 >= Columns) continue;
            const int32 Corner = Row * Columns + Column;
            Triangles.Append({ Corner, Corner + 1, Corner + Columns, Corner + 1, Corner + Columns + 1, Corner + Columns });
        }
    }
    SurfaceNormals.Init(FVector::UpVector, Surface.Num());
    SurfaceColors.Init(FColor(15, 84, 108), Surface.Num());
    WaterMesh->CreateMeshSection(0, Surface, Triangles, SurfaceNormals, WaterUVs, SurfaceColors, NoTangents, false);
    WaterMesh->SetMaterial(0, WaterMaterial);
}

void AGameBrainStage::UpdateWater(const State& Weather)
{
    for (int32 I = 0; I < Surface.Num(); ++I)
    {
        FVector& V = Surface[I];
        double Depth = 3, Foam = 0;
        if (Basin.valid())
        {
            const double X = Basin.axis(2.0 * (I % Columns) / (Columns - 1) - 1, WaterFocus.east, West, East);
            const double Y = Basin.axis(2.0 * (I / Columns) / (Rows - 1) - 1, WaterFocus.north, South, North);
            const auto UV = Basin.uv(X, Y);
            WaterUVs[I] = FVector2D(UV.east, UV.north);
            Depth = Basin.depth(X, Y);
            const double Range = std::hypot(X - WaterFocus.east, Y - WaterFocus.north);
            const double Height = GameBrainWeather::regionalWater(Profile, Waves, Weather, X, Y, Coast, Depth);
            V = WorldPoint(X, Y, GameBrainWeather::lerp(Height, Profile.waterLevel, GameBrainWeather::smooth(32, 90, Range)));
            Foam = .58 * GameBrainWeather::wake({X - VesselPosition.Y / Cm, Y - VesselPosition.X / Cm}, WakeVelocity);
        }
        else if (!Rescue.chart.rafts.empty())
        {
            auto Axis = [](int32 Index, int32 Count)
            {
                const double T = double(Index) / (Count - 1) - .5;
                return 1024 * T * (.055 + 3.78 * T * T);
            };
            const double X = WaterFocus.east + Axis(I % Columns, Columns);
            const double Y = WaterFocus.north + Axis(I / Columns, Rows);
            V = WorldPoint(X, Y, GameBrainWeather::water(Profile, Waves, Weather, X, Y));
            Foam = .58 * GameBrainWeather::wake({X - WaterFocus.east, Y - WaterFocus.north}, WakeVelocity);
        }
        else
        {
            const auto* Bed = WaterBed.empty() ? nullptr : &WaterBed[I];
            V.Z = Cm * GameBrainWeather::water(Profile, Waves, Weather, V.Y / Cm, V.X / Cm, Bed);
            if (Bed) Depth = (*Bed)[0];
        }
        const double Shallow = FMath::Clamp((2.7 - Depth) / 2.7, 0.0, 1.0);
        const double Crest = Foam + FMath::Clamp((V.Z / Cm - Profile.waterLevel) / FMath::Max(.2, Weather.waveHeight) - .26, 0.0, .45);
        SurfaceColors[I] = FLinearColor(.012 + .14 * Shallow + Crest * .8, .11 + .23 * Shallow + Crest * .9,
            .15 + .26 * Shallow + Crest, 1).ToFColor(false);
    }
    for (int32 I = 0; I < Surface.Num(); ++I)
    {
        const FVector Across = Surface[I % Columns < Columns - 1 ? I + 1 : I] - Surface[I % Columns ? I - 1 : I];
        const FVector Along = Surface[I / Columns < Rows - 1 ? I + Columns : I] - Surface[I >= Columns ? I - Columns : I];
        SurfaceNormals[I] = FVector::CrossProduct(Along, Across).GetSafeNormal();
    }
    WaterMesh->UpdateMeshSection(0, Surface, SurfaceNormals, WaterUVs, SurfaceColors, NoTangents);
}

void AGameBrainStage::CreateRain()
{
    Drops.Init(FVector::ZeroVector, DropCount * 3);
    DropColors.Init(FColor(140, 192, 230), DropCount * 3);
    TArray<int32> Triangles;
    for (int32 I = 0; I < Drops.Num(); ++I) Triangles.Add(I);
    RainMesh->CreateMeshSection(0, Drops, Triangles, {}, NoUVs, DropColors, NoTangents, false);
    RainMesh->SetMaterial(0, RainMaterial);
}

void AGameBrainStage::UpdateRain(const State& Weather, const FVector& Eye)
{
    const int32 Visible = FMath::Clamp(FMath::RoundToInt(Weather.rain * 7), 0, DropCount);
    RainMesh->SetVisibility(Visible > 0);
    if (!Visible) return;
    const auto Wind = GameBrainWeather::wind(Profile, Weather, OriginEast + Eye.Y / Cm, OriginNorth + Eye.X / Cm);
    for (int32 I = 0; I < DropCount; ++I)
    {
        const int32 Index = I * 3;
        if (I >= Visible)
        {
            Drops[Index] = Drops[Index + 1] = Drops[Index + 2] = Eye;
            continue;
        }
        const double E = 28 * (Wrap(.618034 * I + Seconds * Wind.east / 66) - .5);
        const double N = 28 * (Wrap(.414214 * I + Seconds * Wind.north / 66) - .5);
        const double Z = 17 * Wrap(.755 * I - Seconds * (.79 + .021 * (I % 6))) - 5;
        const FVector Point = Eye + WorldPoint(E, N, Z);
        Drops[Index] = Point;
        Drops[Index + 1] = Point + WorldPoint(.014, -.012, 0);
        Drops[Index + 2] = Point + WorldPoint(-Wind.east * .012, -Wind.north * .012, .57);
    }
    RainMesh->UpdateMeshSection(0, Drops, {}, NoUVs, DropColors, NoTangents);
}

void AGameBrainStage::UpdatePlants(const State& Weather, const FVector& Eye)
{
    for (const int32 I : Bent) Crowns->UpdateInstanceTransform(I, CrownRest[I], false, false, true);
    const bool HadBent = !Bent.IsEmpty();
    Bent.Reset();
    const FIntPoint Origin(FMath::FloorToInt(Eye.X / 2500), FMath::FloorToInt(Eye.Y / 2500));
    for (int32 DX = -2; DX <= 2; ++DX)
    {
        for (int32 DY = -2; DY <= 2; ++DY)
        {
            const auto* Cell = PlantCells.Find(Origin + FIntPoint(DX, DY));
            if (!Cell) continue;
            for (const int32 I : *Cell)
            {
                const FTransform& Rest = CrownRest[I];
                const FVector At = Rest.GetLocation();
                const double Fade = 1 - FMath::Clamp((FVector::Dist2D(At, Eye) / Cm - 34) / 17, 0.0, 1.0);
                if (Fade <= 0) continue;
                const auto Wind = GameBrainWeather::wind(Profile, Weather, OriginEast + At.Y / Cm, OriginNorth + At.X / Cm);
                FTransform Pose = Rest;
                const double Spring = Fade * (1 + .17 * FMath::Sin(Seconds * 4 + I * 1.71));
                const double NorthTilt = FMath::Clamp(Wind.north * Spring * .43, -24.0, 24.0);
                const double EastTilt = FMath::Clamp(Wind.east * Spring * .43, -24.0, 24.0);
                const FQuat Bend = FRotator(NorthTilt, 0, EastTilt).Quaternion();
                const FVector Pivot(0, 0, Rest.GetScale3D().Z * Cm * .45);
                Pose.SetRotation(Bend * Rest.GetRotation());
                Pose.SetLocation(At - Pivot + Bend.RotateVector(Pivot));
                Crowns->UpdateInstanceTransform(I, Pose, false, false, true);
                Bent.Add(I);
            }
        }
    }
    if (HadBent || !Bent.IsEmpty()) Crowns->MarkRenderStateDirty();
}

bool AGameBrainStage::CanNavigate(const FVector& Point) const
{
    FCollisionQueryParams Query(SCENE_QUERY_STAT(GameBrainWaterGround), true, this);
    if (FittedOperator) Query.AddIgnoredActor(FittedOperator.Get());
    FHitResult Hit;
    const FVector From(Point.X, Point.Y, (FMath::Max(Highest, Profile.waterLevel) + 25) * Cm);
    const FVector To(Point.X, Point.Y, (Profile.waterLevel - 30000) * Cm);
    return GetWorld()->LineTraceSingleByChannel(Hit, From, To, ECC_Visibility, Query)
        && Basin.canEnter(Point.Y / Cm, Point.X / Cm, Hit.ImpactPoint.Z / Cm, Profile.waterLevel);
}

void AGameBrainStage::MoveExplorer(AGameBrainExplorer& Explorer, APlayerController& Controller, const State& Weather, double Step, bool Reset)
{
    Heading += (Button(Controller, EKeys::Right) - Button(Controller, EKeys::Left)) * Step * 68;
    FRotator View = Explorer.View->GetRelativeRotation();
    View.Pitch = FMath::Clamp(View.Pitch + (Button(Controller, EKeys::Up) - Button(Controller, EKeys::Down)) * Step * 55, -85.0, 50.0);
    Explorer.View->SetRelativeRotation(View);
    const FRotator Rotation(0, Heading, 0);
    const FRotationMatrix Basis(Rotation);
    const double Forward = Button(Controller, EKeys::W) - Button(Controller, EKeys::S);
    const double Side = Button(Controller, EKeys::D) - Button(Controller, EKeys::A);
    const double Speed = bFlying ? 2900 : 380;
    FVector Original = Reset ? FVector::ZeroVector :
        (bExpectsFitting || Basin.valid()) && !bFlying ? VesselPosition : Explorer.GetActorLocation();
    FVector Pos = Original;
    Pos += Step * Speed * (Basis.GetUnitAxis(EAxis::X) * Forward + Basis.GetUnitAxis(EAxis::Y) * Side).GetClampedToMaxSize(1);
    if (Controller.WasInputKeyJustPressed(EKeys::F))
    {
        bFlying = !bFlying;
        bInspectFitting = false;
        if (bFlying) Pos.Z = FMath::Max(Pos.Z + 2300, (Highest + 12) * Cm);
        else if (bExpectsFitting || Basin.valid()) Pos = Original = VesselPosition;
        Explorer.View->SetRelativeRotation(FRotator(-15, 0, 0));
    }
    if (bFlying)
    {
        Pos.X = FMath::Clamp(Pos.X, (South - 35) * Cm, (North + 35) * Cm);
        Pos.Y = FMath::Clamp(Pos.Y, (West - 35) * Cm, (East + 35) * Cm);
        Pos.Z = FMath::Clamp(Pos.Z + Step * Speed * (Button(Controller, EKeys::E) - Button(Controller, EKeys::Q)),
            -1000.0, (FMath::Max(Highest, 0.0) + 850) * Cm);
        WaterFocus = { Pos.Y / Cm, Pos.X / Cm };
        WakeVelocity = {};
    }
    else
    {
        Pos.X += Step * Weather.current.north * Cm;
        Pos.Y += Step * Weather.current.east * Cm;
        if (Basin.valid())
        {
            if (!CanNavigate(Pos)) Pos = Original;
            WaterFocus = { Pos.Y / Cm, Pos.X / Cm };
            if (Step > 0)
                WakeVelocity = { (Pos.Y - Original.Y) / (Step * Cm) - Weather.current.east,
                    (Pos.X - Original.X) / (Step * Cm) - Weather.current.north };
            if (!bExpectsFitting) VesselPosition = Pos;
        }
        else
        {
            Pos.X = FMath::Clamp(Pos.X, -Length * 47, Length * 47);
            Pos.Y = FMath::Clamp(Pos.Y, -Width * 47, Width * 47);
            if (Coast.valid() && GameBrainWeather::nearshore(Coast, Pos.Y / Cm, Pos.X / Cm)[0] < .18)
            {
                const double LastEast = FMath::Clamp(Original.Y / Cm, -Width * .47, Width * .47);
                const double LastNorth = FMath::Clamp(Original.X / Cm, -Length * .47, Length * .47);
                const auto Prior = GameBrainWeather::nearshore(Coast, LastEast, LastNorth);
                if (Prior[0] >= .18) { Pos.Y = LastEast * Cm; Pos.X = LastNorth * Cm; }
                else { Pos.Y = 0; Pos.X = 0; }
            }
        }
        if (bExpectsFitting)
        {
            PoseVessel(Pos, Weather, Step);
            if (Controller.WasInputKeyJustPressed(EKeys::C) && FittedOperator && FittedOperator->IsMounted())
                bInspectFitting = !bInspectFitting;
            const double Height = FittedOperator && FittedOperator->IsMounted() ? FittedOperator->WearHeight() : 1;
            const FVector Focus = VesselPosition + FVector(0, 0, Height * Cm);
            const FVector Offset = bInspectFitting ? FVector(-302, 192, 142) : FVector(-2160, 1380, 1120);
            const FVector Eye = VesselPosition + Rotation.RotateVector(Offset);
            Explorer.View->SetRelativeRotation(FRotator::ZeroRotator);
            Explorer.SetActorLocationAndRotation(Eye, (Focus - Eye).Rotation());
            return;
        }
        Pos.Z = Cm * (2.1 + WaterAt(Weather, Pos));
    }
    if (bExpectsFitting) PoseVessel(VesselPosition, Weather, Step);
    Explorer.SetActorLocationAndRotation(Pos, FRotator(0, Heading, 0));
}

double AGameBrainStage::WaterAt(const State& Weather, FVector Point) const
{
    const double EastAt = Point.Y / Cm, NorthAt = Point.X / Cm;
    if (Basin.valid()) return GameBrainWeather::regionalWater(Profile, Waves, Weather, EastAt, NorthAt, Coast, Basin.depth(EastAt, NorthAt));
    if (!Coast.valid()) return GameBrainWeather::water(Profile, Waves, Weather, EastAt, NorthAt);
    const auto Bed = GameBrainWeather::nearshore(Coast, EastAt, NorthAt);
    return GameBrainWeather::water(Profile, Waves, Weather, EastAt, NorthAt, &Bed);
}

void AGameBrainStage::PoseVessel(FVector WaterPosition, const State& Weather, double Step)
{
    const double Yaw = bFlying ? VesselRotation.Yaw : Heading;
    const FRotator Rotation(0, Yaw, 0);
    const FVector Bow = Rotation.RotateVector(FVector(55, 0, 0));
    const FVector Side = Rotation.RotateVector(FVector(0, 44, 0));
    const double Pitch = (WaterAt(Weather, WaterPosition + Bow) - WaterAt(Weather, WaterPosition - Bow)) * 34;
    const double Roll = (WaterAt(Weather, WaterPosition - Side) - WaterAt(Weather, WaterPosition + Side)) * 43;
    WaterPosition.Z = Cm * (WaterAt(Weather, WaterPosition) + .13);
    VesselPosition = WaterPosition;
    VesselRotation = FRotator(FMath::Clamp(Pitch, -24., 24.), Yaw, FMath::Clamp(Roll, -24., 24.));
    PlaceOperator(Weather, Step);
}

void AGameBrainStage::PlaceOperator(const State& Weather, double Step)
{
    const FTransform Pose(VesselRotation, VesselPosition);
    Buoy->SetWorldLocationAndRotation(Pose.TransformPosition(FVector(0, 0, 5.75)), VesselRotation);
    if (!IsValid(FittedOperator) || !FittedOperator->IsMounted())
    {
        FittingStatus = TEXT("The fitted garment could not be opened. See the Unreal log.");
        return;
    }
    FittedOperator->PlaceOnVessel(Pose);
    const FVector Point = Pose.TransformPosition(FVector(0, 0, FittedOperator->WearHeight() * Cm)) / Cm;
    WearMotion.sample({Point.X, Point.Y, Point.Z}, Step);
    const auto Wind = GameBrainWeather::wind(Profile, Weather, OriginEast + VesselPosition.Y / Cm, OriginNorth + VesselPosition.X / Cm);
    const auto& Velocity = WearMotion.velocity;
    const auto& Acceleration = WearMotion.acceleration;
    FittedOperator->AdvanceFitting(Step, FVector(Wind.north - Velocity.x, Wind.east - Velocity.y, -Velocity.z),
        FVector(-Acceleration.x, -Acceleration.y, -9.81 - Acceleration.z), Weather.rain);
    FittingStatus = FString::Printf(TEXT("Garment wetness %.0f%%%s"), FittedOperator->Wetness() * 100,
        bFlying ? TEXT("") : bInspectFitting ? TEXT("  ·  C wide view") : TEXT("  ·  C inspect"));
}

void AGameBrainStage::UpdateStorm(const State& Weather, const FVector& Eye)
{
    const int64 Slot = static_cast<int64>(Seconds / GameBrainWeather::StrikePeriod);
    if (Slot != StrikeSlot)
    {
        StrikeSlot = Slot;
        Strike = GameBrainWeather::strike(Profile, Slot);
        const FVector Point = WorldPoint(Strike.east, Strike.north, Strike.up);
        if (Strike.strength > 0) ThunderQueue.Add({ Point, Strike.at + FVector::Dist(Point, Eye) / (343 * Cm), Strike.strength });
    }
    const double Coverage = GameBrainWeather::lerp(Profile.clearCoverage, 1.0, FMath::Clamp(Weather.rain / 54, 0.0, 1.0));
    Fog->SetFogDensity(FMath::Clamp(205.0 / FMath::Max(10.0, Weather.visibility), .006, .83));
    Fog->SetFogHeightFalloff(FMath::Clamp(180.0 / FMath::Max(180.0, Profile.stormBase + Profile.stormDepth), .07, 1.0));
    Fog->SetFogInscatteringColor(FLinearColor(.38, .52, .65) * FMath::Lerp(1.0, .62, Coverage));
    Sun->SetIntensity(FMath::Lerp(8.0, 1.6, Coverage) + 55 * GameBrainWeather::flash(Strike, Seconds));
    for (int32 I = ThunderQueue.Num() - 1; I >= 0; --I)
    {
        const auto& Arrival = ThunderQueue[I];
        if (Seconds < Arrival.At) continue;
        if (ThunderAudio) UGameplayStatics::PlaySoundAtLocation(this, ThunderAudio, Arrival.Position,
            static_cast<float>(Arrival.Strength), 1, 0, ThunderAttenuation);
        ThunderQueue.RemoveAtSwap(I);
    }
}

void AGameBrainStage::Tick(float DeltaSeconds)
{
    Super::Tick(DeltaSeconds);
    APlayerController* Controller = GetWorld()->GetFirstPlayerController();
    auto* Explorer = Controller ? Cast<AGameBrainExplorer>(Controller->GetPawn()) : nullptr;
    if (!Explorer) return;
    if (!Rescue.chart.rafts.empty())
    {
        UpdateRescue(*Explorer, *Controller, DeltaSeconds);
        return;
    }
    bool Reset = Controller->WasInputKeyJustPressed(EKeys::R);
    if (!Course.gates.empty() && UpdateFlight(*Explorer, *Controller, DeltaSeconds, Reset)) return;
    Seconds += DeltaSeconds;
    if (Reset)
    {
        Seconds = 0;
        NextSurface = 0;
        StrikeSlot = -1;
        Heading = 0;
        bFlying = false;
        bInspectFitting = false;
        WearMotion = {};
        if (FittedOperator) FittedOperator->ResetFitting();
        ThunderQueue.Reset();
        Explorer->View->SetRelativeRotation(FRotator(-15, 0, 0));
    }
    const State Weather = GameBrainWeather::sample(Profile, Seconds);
    MoveExplorer(*Explorer, *Controller, Weather, FMath::Min<double>(DeltaSeconds, .08), Reset);
    const FVector Eye = Explorer->GetActorLocation();
    UpdateStorm(Weather, Eye);
    UpdateRain(Weather, Eye);
    UpdateTraffic(Weather.seconds);
    if (Seconds >= NextSurface)
    {
        UpdateWater(Weather);
        UpdatePlants(Weather, Eye);
        Conditions = FString::Printf(TEXT("%.1f s  ·  Wind %.1f m/s  ·  Rain %.0f mm/h  ·  Visibility %.0f m"),
            Seconds, std::hypot(Weather.wind.east, Weather.wind.north), Weather.rain, Weather.visibility);
        NextSurface = Seconds + 1.0 / 30;
    }
}
