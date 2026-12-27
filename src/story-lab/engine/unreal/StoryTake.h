#pragma once

#include "CoreMinimal.h"
#include "StorySession.h"

namespace GameBrainStory
{
struct BoatPose
{
    FVector Position, Angles, Platform;
    double Size = 0, Scale = 0, Stem = 0, Turn = 0;
};

struct Pose
{
    FVector Eye;
    FRotator Aim;
    float Fov = 0;
    BoatPose Ferry, School;
};

struct Ending
{
    FString Action, Reply, Value, Later;
};

struct Take
{
    Timing Cut;
    FString Title, Opening, Line, Reminder, Clue, Echo;
    Ending Left, Right;
    TArray<Pose> OpeningTrack, LeftTrack, RightTrack;
    Pose Control;
    bool Coast = false, Boats = false;

    bool Load(int Slot = 0);
    const Pose& Sample(Cue Point) const;
    const Ending& Outcome(Route Side) const { return Side == Route::Left ? Left : Right; }
    const FString& Caption(const Clock& Player) const;
};

bool LoadStory(TArray<Take>& Scripts, Session& Story);
}
