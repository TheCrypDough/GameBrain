#pragma once

#include "CoreMinimal.h"
#include "EnvironmentModel.h"
#include "GameFramework/PlayerController.h"
#include "InputCoreTypes.h"
#include "ProceduralMeshComponent.h"
#include "Materials/MaterialInterface.h"

// Both activities use one set of viewport-space touch regions.
struct FFlightButton
{
    float X, Y, W, H;

    bool PressedBy(APlayerController& Controller, bool JustPressed) const
    {
        auto Pressed = [&](const FKey& Key) { return Controller.WasInputKeyJustPressed(Key); };
        float PX = 0, PY = 0;
        if ((JustPressed ? Pressed(EKeys::LeftMouseButton) : Controller.IsInputKeyDown(EKeys::LeftMouseButton))
            && Controller.GetMousePosition(PX, PY) && Contains(PX, PY)) return true;
        for (int32 I = 0; I < 2; ++I)
        {
            bool Down = false;
            Controller.GetInputTouchState(static_cast<ETouchIndex::Type>(I), PX, PY, Down);
            if (Down && (!JustPressed || Pressed(I == 0 ? EKeys::Touch1 : EKeys::Touch2)) && Contains(PX, PY)) return true;
        }
        return false;
    }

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
