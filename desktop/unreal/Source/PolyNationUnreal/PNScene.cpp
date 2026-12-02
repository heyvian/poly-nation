#include "PNScene.h"
#include "PNBakedGeometry.h"
#include "Misc/FileHelper.h"
#include "Serialization/JsonReader.h"
#include "Serialization/JsonSerializer.h"

FVector PNVector(const TArray<TSharedPtr<FJsonValue>>& Values, double Scale)
{
    if (Values.Num() != 3) return FVector::ZeroVector;
    return FVector(Values[0]->AsNumber(), Values[2]->AsNumber(), Values[1]->AsNumber()) * Scale;
}

namespace
{
TSharedPtr<FJsonObject> Parse(const FString& Text)
{
    TSharedPtr<FJsonObject> Json;
    FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Text), Json);
    return Json;
}

bool ReadChunk(const FString& Name, const FJsonObject& Primitive, const FJsonObject& Root,
    PNBakedGeometry::Slice Bytes, FPNChunk& Output)
{
    const TArray<TSharedPtr<FJsonValue>>& Accessors = Root.GetArrayField(TEXT("accessors"));
    const auto Attributes = Primitive.GetObjectField(TEXT("attributes"));
    const int32 PositionId = Attributes->GetIntegerField(TEXT("POSITION"));
    const int32 NormalId = Attributes->GetIntegerField(TEXT("NORMAL"));
    const int32 ColorId = Attributes->GetIntegerField(TEXT("COLOR_0"));
    if (!Accessors.IsValidIndex(PositionId) || !Accessors.IsValidIndex(NormalId) || !Accessors.IsValidIndex(ColorId))
        return false;
    const auto Position = Accessors[PositionId]->AsObject();
    const auto Normal = Accessors[NormalId]->AsObject();
    const auto Color = Accessors[ColorId]->AsObject();
    const int32 Count = Position->GetIntegerField(TEXT("count"));
    const int32 View = Position->GetIntegerField(TEXT("bufferView"));
    const auto& Views = Root.GetArrayField(TEXT("bufferViews"));
    if (Count <= 0 || Count % 3 || !Views.IsValidIndex(View) ||
        Normal->GetIntegerField(TEXT("bufferView")) != View || Color->GetIntegerField(TEXT("bufferView")) != View ||
        Position->GetIntegerField(TEXT("byteOffset")) != 0 || Normal->GetIntegerField(TEXT("byteOffset")) != 12 ||
        Color->GetIntegerField(TEXT("byteOffset")) != 24 ||
        Position->GetIntegerField(TEXT("componentType")) != 5126 || Normal->GetIntegerField(TEXT("componentType")) != 5126 ||
        Color->GetIntegerField(TEXT("componentType")) != 5121 || !Color->GetBoolField(TEXT("normalized")) ||
        Normal->GetIntegerField(TEXT("count")) != Count || Color->GetIntegerField(TEXT("count")) != Count)
        return false;
    const auto Buffer = Views[View]->AsObject();
    const int64 Offset = Buffer->GetNumberField(TEXT("byteOffset"));
    const int64 Length = int64(Count) * PNBakedGeometry::Stride;
    if (Buffer->GetIntegerField(TEXT("buffer")) != 0 || Buffer->GetIntegerField(TEXT("byteStride")) != int32(PNBakedGeometry::Stride) ||
        Buffer->GetNumberField(TEXT("byteLength")) != Length || Offset < 0 || Offset + Length > int64(Bytes.Size))
        return false;

    const int32 FinishId = Primitive.GetIntegerField(TEXT("material"));
    const auto& Materials = Root.GetArrayField(TEXT("materials"));
    if (!Materials.IsValidIndex(FinishId)) return false;
    const auto Material = Materials[FinishId]->AsObject();
    TArray<FString> Family;
    Material->GetStringField(TEXT("name")).ParseIntoArray(Family,TEXT("_"));
    if (Family.Num() != 3 || Family[0] != TEXT("Family") || !Family[1].IsNumeric()) return false;

    Output.Name = Name;
    Output.Finish = FCString::Atoi(*Family[1]);
    Output.bGlass = Family[2] == TEXT("true");
    Output.bCollision = Name.StartsWith(TEXT("PN_Solid_"));
    Output.Points.Reserve(Count);
    Output.Normals.Reserve(Count);
    Output.UVs.Reserve(Count);
    Output.Colors.Reserve(Count);
    Output.Triangles.Reserve(Count);
    // Match the web renderer's metre-spaced grain on ground and vertical faces.
    constexpr double TileWidth[] = {1,5.4,2.6,3.8,3.6,2.3,2.9,5.1,6.7,3.1,5.6,3.5,2.8};
    const double Period = TileWidth[FMath::Clamp(Output.Finish,0,int32(UE_ARRAY_COUNT(TileWidth))-1)] * 100.0;
    for (int32 I = 0; I < Count; ++I)
    {
        PNBakedGeometry::Vertex V{};
        if (!PNBakedGeometry::ReadVertex(Bytes.Data + Offset + I * PNBakedGeometry::Stride, V))
            return false;
        Output.Points.Emplace(V.X, V.Y, V.Z);
        Output.Normals.Add(FVector(V.Nx,V.Ny,V.Nz).GetSafeNormal());
        if (FMath::Abs(V.Nz) > .59)
            Output.UVs.Emplace((V.X*.86+V.Y*.51)/Period,(V.Y*.86-V.X*.51)/Period);
        else
            Output.UVs.Emplace((FMath::Abs(V.Nx) > FMath::Abs(V.Ny) ? V.Y : V.X)/Period,V.Z/Period);
        Output.Colors.Emplace(V.R/255.f, V.G/255.f, V.B/255.f, V.A/255.f);
        Output.Triangles.Add(I);
    }
    return true;
}
}

TSharedPtr<FPNScene> FPNScene::Read(const FString& Directory)
{
    const auto Result = MakeShared<FPNScene>();
    FString Notes;
    TArray<uint8> File;
    if (!FFileHelper::LoadFileToString(Notes, *(Directory / TEXT("scene.json"))) ||
        !FFileHelper::LoadFileToArray(File, *(Directory / TEXT("scene.glb"))))
    {
        Result->Error = TEXT("The prepared scene could not be opened.");
        return Result;
    }
    Result->Metadata = Parse(Notes);
    PNBakedGeometry::Slice Json, Geometry;
    if (!Result->Metadata || Result->Metadata->GetIntegerField(TEXT("version")) != 1 ||
        !PNBakedGeometry::ReadContainer({File.GetData(), size_t(File.Num())}, Json, Geometry))
    {
        Result->Error = TEXT("The scene cache has an unsupported version.");
        return Result;
    }
    const FUTF8ToTCHAR Characters(reinterpret_cast<const ANSICHAR*>(Json.Data), int32(Json.Size));
    const auto Root = Parse(FString(Characters.Length(), Characters.Get()));
    if (Root)
    {
        const auto& Meshes = Root->GetArrayField(TEXT("meshes"));
        for (const auto& Value : Root->GetArrayField(TEXT("nodes")))
        {
            const auto Node = Value->AsObject();
            const int32 MeshId = Node->GetIntegerField(TEXT("mesh"));
            if (!Meshes.IsValidIndex(MeshId)) break;
            const auto& Primitives = Meshes[MeshId]->AsObject()->GetArrayField(TEXT("primitives"));
            if (Primitives.Num() != 1) break;
            FPNChunk Chunk;
            if (!ReadChunk(Node->GetStringField(TEXT("name")),*Primitives[0]->AsObject(),*Root,Geometry,Chunk)) break;
            Result->Chunks.Add(MoveTemp(Chunk));
        }
        if (Result->Chunks.Num() == Root->GetArrayField(TEXT("nodes")).Num() &&
            !Result->Chunks.IsEmpty() && !Result->Chunks.Last().Points.IsEmpty())
            return Result;
    }
    Result->Chunks.Reset();
    Result->Error = TEXT("The scene contains an invalid mesh batch.");
    return Result;
}
