#pragma once
#include <cstddef>
#include <cstdint>
#include <cstring>
#include <cmath>

// GLB layout and axis conversion are shared by the Unreal loader and the portable verification.
namespace PNBakedGeometry
{
inline uint32_t Word(const uint8_t* Data)
{
    return uint32_t(Data[0]) | (uint32_t(Data[1]) << 8) | (uint32_t(Data[2]) << 16) | (uint32_t(Data[3]) << 24);
}

inline float Float(const uint8_t* Data)
{
    const uint32_t Bits = Word(Data);
    float Value;
    std::memcpy(&Value, &Bits, sizeof(Value));
    return Value;
}

struct Slice
{
    const uint8_t* Data = nullptr;
    size_t Size = 0;
};

inline bool ReadContainer(Slice File, Slice& Json, Slice& Geometry)
{
    if (File.Size < 28 || Word(File.Data) != 0x46546c67 || Word(File.Data + 4) != 2 || Word(File.Data + 8) != File.Size)
        return false;
    const size_t JsonSize = Word(File.Data + 12);
    if (JsonSize < 2 || JsonSize % 4 || JsonSize > File.Size - 28 || Word(File.Data + 16) != 0x4e4f534a)
        return false;
    const size_t Tail = 20 + JsonSize;
    const size_t GeometrySize = Word(File.Data + Tail);
    if (GeometrySize != File.Size - Tail - 8 || Word(File.Data + Tail + 4) != 0x004e4942)
        return false;
    Json = {File.Data + 20, JsonSize};
    Geometry = {File.Data + Tail + 8, GeometrySize};
    return true;
}

struct Vertex
{
    float X, Y, Z, Nx, Ny, Nz;
    uint8_t R, G, B, A;
};

constexpr size_t Stride = 28;

inline bool ReadVertex(const uint8_t* Raw, Vertex& V)
{
    // The solver bakes in metres, with Y up. Unreal uses centimetres and Z up.
    V = {Float(Raw) * 100, Float(Raw + 8) * 100, Float(Raw + 4) * 100,
        Float(Raw + 12), Float(Raw + 20), Float(Raw + 16), Raw[24], Raw[25], Raw[26], Raw[27]};
    return std::isfinite(V.X) && std::isfinite(V.Y) && std::isfinite(V.Z) &&
           std::isfinite(V.Nx) && std::isfinite(V.Ny) && std::isfinite(V.Nz);
}
}
