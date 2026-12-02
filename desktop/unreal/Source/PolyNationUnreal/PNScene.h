#pragma once

#include "CoreMinimal.h"
#include "Dom/JsonObject.h"

struct FPNChunk
{
    FString Name;
    int32 Finish = 0;
    bool bGlass = false;
    bool bCollision = false;
    TArray<FVector> Points;
    TArray<FVector> Normals;
    TArray<FVector2D> UVs;
    TArray<FLinearColor> Colors;
    TArray<int32> Triangles;
};

struct FPNScene
{
    TSharedPtr<FJsonObject> Metadata;
    TArray<FPNChunk> Chunks;
    FString Error;
    static TSharedPtr<FPNScene> Read(const FString& Directory);
};

FVector PNVector(const TArray<TSharedPtr<FJsonValue>>& Values, double Scale = 100);
