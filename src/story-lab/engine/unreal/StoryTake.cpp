#include "StoryTake.h"
#include "Dom/JsonObject.h"
#include "Misc/FileHelper.h"
#include "Misc/Paths.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

namespace GameBrainStory
{
namespace
{
using Object = TSharedPtr<FJsonObject>;
using Values = TArray<TSharedPtr<FJsonValue>>;

Object Child(const Object& Parent, const TCHAR* Key)
{
    const Object* Value = nullptr;
    return Parent && Parent->TryGetObjectField(Key, Value) && Value ? *Value : nullptr;
}

bool Words(const Object& Source, const TCHAR* Key, FString& Out)
{
    return Source && Source->TryGetStringField(Key, Out) && !Out.IsEmpty();
}

bool Number(const Object& Source, const TCHAR* Key, double& Out)
{
    return Source && Source->TryGetNumberField(Key, Out) && FMath::IsFinite(Out) && FMath::Abs(Out) <= 100000.0;
}

bool Frames(const Object& Source, const TCHAR* Key, int& Out)
{
    double Count;
    if (!Number(Source, Key, Count) || Count < 1 || Count > 2160 || Count != int(Count)) return false;
    Out = int(Count);
    return true;
}

bool Vector(const Object& Source, const TCHAR* Key, FVector& Out, bool Position = true)
{
    const Values* Entries = nullptr;
    if (!Source || !Source->TryGetArrayField(Key, Entries) || !Entries || Entries->Num() != 3) return false;
    double V[3];
    for (int32 Index = 0; Index < 3; ++Index)
    {
        const auto& Entry = (*Entries)[Index];
        if (!Entry || !Entry->TryGetNumber(V[Index]) || !FMath::IsFinite(V[Index]) || FMath::Abs(V[Index]) > 100000)
            return false;
    }
    // (east, up, south) metres to (north, east, up) centimetres.
    Out = Position ? FVector(-V[2], V[0], V[1]) * 100 : FVector(V[0], V[1], V[2]);
    return true;
}

bool Vessel(const Object& Item, BoatPose& Out)
{
    return Vector(Item, TEXT("position"), Out.Position) && Vector(Item, TEXT("rotation"), Out.Angles, false)
        && Vector(Item, TEXT("platform"), Out.Platform) && Number(Item, TEXT("scale"), Out.Scale)
        && Number(Item, TEXT("size"), Out.Size) && Number(Item, TEXT("stemSize"), Out.Stem)
        && Number(Item, TEXT("turn"), Out.Turn);
}

bool ReadPose(const Object& Source, bool WithBoats, Pose& Out)
{
    const auto Lens = Child(Source, TEXT("camera"));
    double Heading, Pitch, Fov;
    if (!Vector(Lens, TEXT("eye"), Out.Eye) || !Number(Lens, TEXT("heading"), Heading)
        || !Number(Lens, TEXT("pitch"), Pitch) || !Number(Lens, TEXT("horizontalFov"), Fov) || Fov < 1 || Fov >= 180)
        return false;
    Out.Aim = FRotator(Pitch, Heading, 0);
    Out.Fov = float(Fov);
    const auto Pair = Child(Source, TEXT("boats"));
    if (!WithBoats) return !Pair;
    return Vessel(Child(Pair, TEXT("left")), Out.Ferry) && Vessel(Child(Pair, TEXT("right")), Out.School);
}

bool ReadTrack(const Object& Source, const TCHAR* Key, bool WithBoats, TArray<Pose>& Out)
{
    const Values* Entries = nullptr;
    if (!Source || !Source->TryGetArrayField(Key, Entries) || !Entries || Entries->Num() > 2160) return false;
    Out.Reset(Entries->Num());
    for (const auto& Entry : *Entries)
    {
        const Object* Value = nullptr;
        if (!Entry || !Entry->TryGetObject(Value) || !Value || !ReadPose(*Value, WithBoats, Out.AddDefaulted_GetRef()))
            return false;
    }
    return true;
}
}

bool LoadStory(TArray<Take>& Scripts, Session& Story)
{
    const auto File = FPaths::Combine(FPaths::ProjectContentDir(), TEXT("GameBrainData"), TEXT("routes.json"));
    Object Root;
    FString Json, Format;
    double Left, Right;
    Destinations Map;
    if (!FFileHelper::LoadFileToString(Json, *File) || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Json), Root)
        || !Words(Root, TEXT("format"), Format) || Format != TEXT("gamebrain.unreal.paths.v1")
        || !Frames(Root, TEXT("rooms"), Map.Rooms)
        || !Number(Root, TEXT("left"), Left) || Left != int(Left)
        || !Number(Root, TEXT("right"), Right) || Right != int(Right)) return false;
    Map.Left = int(Left);
    Map.Right = int(Right);
    if (!Map.Valid()) return false;
    Scripts.Reset();
    Scripts.SetNum(Map.Rooms);
    Story = Session{};
    Story.Links = Map;
    for (int Slot = 0; Slot < Map.Rooms; ++Slot)
    {
        if (!Scripts[Slot].Load(Slot)) return false;
        Story.Cuts[Slot] = Scripts[Slot].Cut;
    }
    return true;
}

bool Take::Load(int Slot)
{
    if (Slot < 0 || Slot > 2) return false;
    const FString Name = Slot == 0 ? TEXT("story.json") : FString::Printf(TEXT("story%d.json"), Slot);
    const auto File = FPaths::Combine(FPaths::ProjectContentDir(), TEXT("GameBrainData"), Name);
    FString Json, Format, Film;
    Object Root;
    int Rate;
    if (!FFileHelper::LoadFileToString(Json, *File) || !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Json), Root)
        || !Words(Root, TEXT("format"), Format) || Format != TEXT("gamebrain.scene.v1")
        || !Frames(Root, TEXT("fps"), Rate) || Rate != 24 || !Root->TryGetBoolField(TEXT("coast"), Coast)) return false;
    const Object Scene = Child(Root, TEXT("scene"));
    if (!Words(Scene, TEXT("film"), Film) || (Film != TEXT("left") && Film != TEXT("right"))) return false;
    Cut.Film = Film == TEXT("left") ? Route::Left : Route::Right;
    if (!Frames(Scene, TEXT("reveal"), Cut.Reveal) || !Frames(Scene, TEXT("handoff"), Cut.Handoff)
        || !Frames(Scene, TEXT("reaction"), Cut.Reaction) || !Frames(Scene, TEXT("payoff"), Cut.Payoff)
        || !Words(Scene, TEXT("title"), Title) || !Words(Scene, TEXT("opening"), Opening)
        || !Words(Scene, TEXT("line"), Line) || !Words(Scene, TEXT("reminder"), Reminder)
        || !Words(Scene, TEXT("clue"), Clue) || !Words(Scene, TEXT("echo"), Echo)
        || !Words(Scene, TEXT("left"), Left.Action) || !Words(Scene, TEXT("leftReply"), Left.Reply)
        || !Words(Scene, TEXT("leftValue"), Left.Value) || !Words(Scene, TEXT("leftLater"), Left.Later)
        || !Words(Scene, TEXT("right"), Right.Action) || !Words(Scene, TEXT("rightReply"), Right.Reply)
        || !Words(Scene, TEXT("rightValue"), Right.Value) || !Words(Scene, TEXT("rightLater"), Right.Later)
        || Left.Action == Right.Action || Left.Value == Right.Value || Left.Later == Right.Later) return false;
    const Object Mark = Child(Root, TEXT("control"));
    Boats = Child(Mark, TEXT("boats")).IsValid();
    const auto Shots = Child(Root, TEXT("shots"));
    return (!Boats || Coast) && ReadPose(Mark, Boats, Control)
        && ReadTrack(Shots, TEXT("opening"), Boats, OpeningTrack)
        && ReadTrack(Shots, TEXT("left"), Boats, LeftTrack)
        && ReadTrack(Shots, TEXT("right"), Boats, RightTrack)
        && Cut.Valid(OpeningTrack.Num(), LeftTrack.Num(), RightTrack.Num());
}

const Pose& Take::Sample(Cue Point) const
{
    switch (Point.Source)
    {
        case Track::Opening: return OpeningTrack[Point.Index];
        case Track::Left: return LeftTrack[Point.Index];
        case Track::Right: return RightTrack[Point.Index];
        default: return Control;
    }
}

const FString& Take::Caption(const Clock& Player) const
{
    switch (Player.View().Words)
    {
        case Beat::Opening: return Opening;
        case Beat::Reveal: return Line;
        case Beat::Reminder: return Reminder;
        case Beat::Reaction: return Outcome(Player.Result()).Reply;
        default: return Outcome(Player.Result()).Later;
    }
}
}
