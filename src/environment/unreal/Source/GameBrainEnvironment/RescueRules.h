#pragma once

#include "EnvironmentModel.h"
#include <cstdint>
#include <functional>

namespace GameBrainRescue
{
struct Point { double x, z; };
struct Chart
{
    std::vector<Point> rafts;
    double pickupRadius = 0, pickupSpeed = 0, alongsideSeconds = 0;
    bool moored = false;
};

// Chart metres, +x east and +z south. The stage supplies the wave field and
// converts to Unreal centimetres. Six hull contacts advance at 90 Hz.
struct Run
{
    using Surface = std::function<double(double, double)>;
    static constexpr double Tick = 1.0 / 90;
    static constexpr Point stations[] = {
        {-.48, -1.73}, {.48, -1.73}, {-.89, 0}, {.89, 0}, {-.77, 1.73}, {.77, 1.73}
    };
    Chart chart;
    const GameBrainWeather::Region* basin = nullptr;
    std::vector<std::uint8_t> buildings;
    std::vector<Point> Rafts;
    double X = 0, Y = 0, Z = 0, Vx = 0, Vz = 0, Heading = 0, Pitch = 0, Roll = 0;
    double Elapsed = 0, Alongside = 0, Speed = 0, vy = 0, yaw = 0, pitchSpeed = 0, rollSpeed = 0, remainder = 0;
    bool Grounded = false, Underway = false;
    std::size_t Aboard = 0;

    void Reset(double level)
    {
        Rafts = chart.rafts;
        Aboard = 0;
        Grounded = Underway = false;
        X = Z = Vx = Vz = Pitch = Roll = Elapsed = Alongside = Speed = vy = yaw = pitchSpeed = rollSpeed = remainder = 0;
        Y = level + .17;
        Heading = 0;
        if (chart.moored) Heading = Bearing();
    }
    bool Finished() const { return Aboard == Rafts.size(); }
    const Point& Target() const { return Rafts[std::min(Aboard, Rafts.size() - 1)]; }
    double Distance() const { return Length(Target().x - X, Target().z - Z); }
    double Bearing() const { return std::atan2(Target().x - X, Z - Target().z) - Heading; }
    static double Length(double x, double y) { return std::sqrt(x * x + y * y); }

    bool Afloat(double x, double z)
    {
        if (x < basin->west + .7 || x >= basin->east - .7 || -z <= basin->south + .7 || -z > basin->north - .7) return false;
        if (!buildings.empty() && std::abs(x) <= 180 && std::abs(z) <= 180)
        {
            int cell = ((int)std::floor(z + .5) + 180) * 361 + (int)std::floor(x + .5) + 180;
            if ((buildings[cell >> 3] & (1 << (cell & 7))) != 0) return false;
        }
        return basin->depth(x, -z) > .3;
    }

    bool Fits(double x, double z, double angle)
    {
        if (!Afloat(x, z)) return false;
        double s = std::sin(angle), c = std::cos(angle);
        for (const auto& [side, aft] : stations)
            if (!Afloat(x + c * side - s * aft, z + s * side + c * aft)) return false;
        return true;
    }

    void Integrate(double throttle, double wheel, const GameBrainWeather::State& state, const Surface& water)
    {
        double s = std::sin(Heading), c = std::cos(Heading);
        double u = Vx - state.current.east, v = Vz + state.current.north;
        double ahead = u * s - v * c, across = u * c + v * s;
        double lift = 0, pitchTorque = 0, rollTorque = 0;
        for (const auto& [side, aft] : stations)
        {
            double height = water(X + c * side - s * aft, Z + s * side + c * aft);
            double depth = height - (Y + side * std::sin(Roll) - aft * std::sin(Pitch) - .40);
            if (depth <= 0) continue;
            double vertical = vy + side * rollSpeed - aft * pitchSpeed;
            double force = std::max(0.0, 9.81 * std::min(depth / .23, 3.4) - vertical * 7.8 * std::min(1.0, depth / .23)) / 6;
            lift += force;
            pitchTorque -= aft * force;
            rollTorque += side * force;
        }
        double traction = std::min(1.0, lift / 8);
        double thrust = throttle * (throttle < 0 ? 6 : 11) * traction;
        double drive = thrust - traction * ahead * (.29 + .054 * std::abs(ahead));
        double lateral = -traction * across * (3.1 + .27 * std::abs(across));
        double airX = state.wind.east - Vx, airZ = -state.wind.north - Vz;
        double wind = .0016 * Length(airX, airZ);
        Vx += (s * drive + c * lateral + wind * airX) * Tick;
        Vz += (-c * drive + s * lateral + wind * airZ) * Tick;
        double turn = wheel * (ahead < -1 ? -1 : 1) * (.65 + .55 * std::min(1.0, std::abs(ahead) / 5));
        yaw += (turn * traction - yaw) * 4.5 * Tick;
        double angle = Heading + yaw * Tick;
        double x = X + Vx * Tick, z = Z + Vz * Tick;
        Grounded = chart.moored && !Fits(x, z, angle);
        if (Grounded)
        {
            if (Fits(X, Z, angle)) Heading = angle;
            Vx = Vz = 0;
        }
        else { X = x; Z = z; Heading = angle; }
        Speed = chart.moored ? Length(Vx, Vz) : Length(Vx - state.current.east, Vz + state.current.north);
        vy += (lift - 9.81) * Tick;
        Y += vy * Tick;
        pitchSpeed += (pitchTorque / 2.3 + .24 * thrust - 1.2 * pitchSpeed) * Tick;
        rollSpeed += (rollTorque / .78 - .56 * yaw * ahead - 1.4 * rollSpeed) * Tick;
        Pitch = std::max(-.62, std::min(.62, Pitch + pitchSpeed * Tick));
        Roll = std::max(-.76, std::min(.76, Roll + rollSpeed * Tick));
        Elapsed += Tick;
    }

    // Match the browser input vector before applying thrust and steering.
    // The clock and crews wait for the first movement command.
    void Pilot(double delta, double drive, double steer, const GameBrainWeather::State& state, const Surface& water)
    {
        if (delta <= 0 || Finished()) return;
        const double length = Length(drive, steer);
        if (length > 0) Underway = true;
        if (!Underway) { Y = water(X, Z) + .17; return; }
        const double scale = std::max(1.0, length);
        Advance(std::min(.05, delta), drive / scale, steer / scale, state, water);
    }

    void Advance(double delta, double throttle, double wheel, const GameBrainWeather::State& state, const Surface& water)
    {
        if (Finished() || delta <= 0) return;
        delta = std::min(.1, delta);
        remainder += delta;
        while (remainder + 1e-10 >= Tick)
        {
            Integrate(throttle, wheel, state, water);
            remainder -= Tick;
        }
        if (!chart.moored) for (auto& raft : Rafts)
        {
            raft.x += state.current.east * delta;
            raft.z -= state.current.north * delta;
        }
        Alongside = Distance() <= chart.pickupRadius && Speed <= chart.pickupSpeed ? Alongside + delta : 0;
        if (Alongside >= chart.alongsideSeconds) { Aboard++; Alongside = 0; }
    }

};
}
