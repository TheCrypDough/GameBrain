#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <vector>

namespace GameBrainWeather
{
constexpr double Tau = 6.28318530717958647692;
constexpr double StrikePeriod = 8;

struct Frame
{
    double at, windEast, windNorth, gust, rain, visibility, waveHeight, currentEast, currentNorth;
};

struct Profile
{
    std::vector<Frame> frames;
    int seed = 0;
    double waterLevel = 0, stormBase = 0, stormDepth = 0, clearCoverage = 0;
    bool thunder = false;
};

struct Vector
{
    double east, north;
};

struct State
{
    double seconds, gust, rain, visibility, waveHeight, windChop, gustStrength;
    Vector wind, current, drift, baseWind, windDrift;
};

struct Wave
{
    double share, east, north, waveNumber, speed, phase;
};

struct Strike
{
    double at = 0, east = 0, north = 0, up = 0, tilt = 0, strength = 0;
};

struct Coast
{
    int samples = 0;
    double span = 0;
    std::vector<float> field;
    bool valid() const { return samples >= 2 && samples <= 129 && span >= 24 && span <= 512
        && field.size() == static_cast<std::size_t>(samples * samples * 8); }
};

inline double lerp(double a, double b, double ratio)
{
    return a + (b - a) * ratio;
}

inline State sample(const Profile& profile, double time)
{
    const double seconds = std::max(0.0, time);
    const double keyTime = std::min(seconds, profile.frames.back().at);
    const auto right = std::lower_bound(profile.frames.begin(), profile.frames.end(), keyTime,
        [](const Frame& frame, double key) { return frame.at < key; });
    const auto left = right == profile.frames.begin() ? right : right - 1;
    const double ratio = left == right ? 0 : (keyTime - left->at) / (right->at - left->at);
    const auto at = [&](double Frame::*field) { return lerp((*left).*field, (*right).*field, ratio); };
    const Vector base = { at(&Frame::windEast), at(&Frame::windNorth) };
    const Vector current = { at(&Frame::currentEast), at(&Frame::currentNorth) };
    const double speed = std::hypot(base.east, base.north);
    const double phase = (profile.seed % 997) / 997.0 * Tau;
    const double gustStrength = at(&Frame::gust);
    const double gustSignal = .5 + .3 * std::sin(seconds * 1.4 + phase) + .2 * std::sin(seconds * 2.7 + phase * 2);
    const double scale = gustSignal * gustStrength / std::max(speed, 1.5);
    const double gust = speed * scale;
    const double height = at(&Frame::waveHeight);
    Vector drift = { (seconds - keyTime) * current.east, (seconds - keyTime) * current.north };
    Vector windDrift = { (seconds - keyTime) * base.east, (seconds - keyTime) * base.north };
    for (auto end = profile.frames.begin() + 1; end <= right; ++end)
    {
        const auto start = end - 1;
        const double elapsed = std::min(keyTime, end->at) - start->at;
        const double half = .5 * elapsed / (end->at - start->at);
        drift.east += elapsed * lerp(start->currentEast, end->currentEast, half);
        drift.north += elapsed * lerp(start->currentNorth, end->currentNorth, half);
        windDrift.east += elapsed * lerp(start->windEast, end->windEast, half);
        windDrift.north += elapsed * lerp(start->windNorth, end->windNorth, half);
    }
    return { seconds, gust, at(&Frame::rain), at(&Frame::visibility), height, height * .17 * std::min((speed + gust) / 25, 1.0),
        gustStrength, { base.east * (1 + scale), base.north * (1 + scale) }, current, drift, base, windDrift };
}

inline Vector wind(const Profile& profile, const State& state, double east, double north)
{
    const double x = east - state.windDrift.east, y = north - state.windDrift.north;
    const double phase = (profile.seed % 997) / 997.0 * Tau;
    const double front = Tau * (.85 * x + .53 * y) / 43 + phase;
    const double eddy = Tau * (-.39 * x + .92 * y) / 16 - phase;
    const double surge = .5 + .35 * std::sin(front) + .15 * std::sin(eddy);
    const Vector base = state.baseWind;
    const double scale = state.gustStrength / std::max(std::hypot(base.east, base.north), 1.5);
    const double sideways = .24 * scale * surge * std::sin(eddy);
    return { base.east * (1 + surge * scale) - base.north * sideways, base.north * (1 + surge * scale) + base.east * sideways };
}

inline std::array<Wave, 3> waves(int seed, double east, double north)
{
    constexpr double bands[3][4] = { { .56, 7.5, 1.7, .16 }, { .30, 4.2, 2.5, .93 }, { .14, 2.1, 3.6, -.62 } };
    const double angle = (seed % 360) / 360.0 * Tau;
    std::array<Wave, 3> result{};
    for (int i = 0; i < 3; ++i)
    {
        const double x = std::cos(angle + bands[i][3]), y = std::sin(angle + bands[i][3]), k = Tau / bands[i][1];
        const double phase = ((static_cast<std::int64_t>(seed) + 53 * i) % 997) / 997.0 * Tau + k * (x * east + y * north);
        result[i] = { bands[i][0], x, y, k, bands[i][2], std::fmod(std::fmod(phase, Tau) + Tau, Tau) };
    }
    return result;
}

inline std::array<double, 7> nearshore(const Coast& coast, double east, double north)
{
    const double x = std::clamp(east / coast.span + .5, 0.0, 1.0) * (coast.samples - 1);
    const double y = std::clamp(north / coast.span + .5, 0.0, 1.0) * (coast.samples - 1);
    const int xi = static_cast<int>(x), yi = static_cast<int>(y);
    const int right = std::min(xi + 1, coast.samples - 1), top = std::min(yi + 1, coast.samples - 1);
    std::array<double, 7> result{};
    for (int channel = 0; channel < 7; ++channel)
    {
        const int offset = channel < 4 ? channel : 4 * coast.samples * coast.samples + channel - 4;
        const auto at = [&](int column, int row) { return coast.field[(row * coast.samples + column) * 4 + offset]; };
        result[channel] = lerp(lerp(at(xi, yi), at(right, yi), x - xi), lerp(at(xi, top), at(right, top), x - xi), y - yi);
    }
    return result;
}

inline double water(const Profile& profile, const std::array<Wave, 3>& bands, const State& state,
    double east, double north, const std::array<double, 7>* bed = nullptr)
{
    double offset = 0, total = 0;
    for (int i = 0; i < 3; ++i)
    {
        const Wave& wave = bands[i];
        const double phase = wave.waveNumber * (wave.east * (east - state.drift.east) + wave.north * (north - state.drift.north))
            - state.seconds * wave.speed + wave.phase + (bed ? (*bed)[i + 1] : 0);
        const double amplitude = (state.waveHeight * wave.share + (i == 2 ? state.windChop : 0)) * (bed ? (*bed)[i + 4] : 1) / 2;
        total += amplitude;
        offset += amplitude * std::sin(phase);
    }
    return profile.waterLevel + offset * (bed && total > 0 ? std::min(1.0, std::max(0.0, (*bed)[0]) * .39 / total) : 1);
}

inline Strike strike(const Profile& profile, std::int64_t slot)
{
    if (!profile.thunder || slot < 0) return {};
    constexpr std::int64_t prime = 2147483647;
    std::int64_t random = (profile.seed + (slot % prime) * 104729) % (prime - 1) + 1;
    const auto draw = [&]() { random = random * 48271 % prime; return static_cast<double>(random) / prime; };
    const double time = slot * StrikePeriod + 1.1 + 4 * draw();
    const double azimuth = draw() * Tau, range = 240 + 840 * draw(), tilt = draw() * Tau;
    const double rain = sample(profile, time).rain;
    if (rain < 8) return {};
    return { time, range * std::cos(azimuth), range * std::sin(azimuth), profile.stormBase + profile.stormDepth * .38,
        tilt, std::clamp(rain / 32, .24, 1.0) };
}

inline double flash(const Strike& strike, double seconds)
{
    const double age = seconds - strike.at;
    if (age < 0 || age >= .48) return 0;
    return strike.strength * (std::exp(-age * 23) + std::max(0.0, 1 - std::abs(age - .16) * 21) * .45);
}
}
