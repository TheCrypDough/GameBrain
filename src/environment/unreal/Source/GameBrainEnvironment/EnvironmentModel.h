#pragma once

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>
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

struct Region
{
    int columns = 0, rows = 0;
    double west = 0, south = 0, east = 0, north = 0;
    std::vector<float> depths;

    bool valid() const
    {
        return columns >= 2 && rows >= 2 && columns <= 2048 && rows <= 2048 &&
            west < 0 && south < 0 && east > 0 && north > 0 && std::isfinite(east - west + north - south) &&
            depths.size() == static_cast<std::size_t>(columns * rows);
    }

    double depth(double x, double y) const
    {
        if (!valid() || !(x >= west && x <= east && y >= south && y <= north)) return 0;
        const double u = (x - west) / (east - west) * (columns - 1);
        const double v = (y - south) / (north - south) * (rows - 1);
        const int left = static_cast<int>(u), bottom = static_cast<int>(v);
        const auto row = [&](int index) {
            const int i = index * columns;
            return lerp(depths[i + left], depths[i + std::min(columns - 1, left + 1)], u - left);
        };
        return lerp(row(bottom), row(std::min(rows - 1, bottom + 1)), v - bottom);
    }

    bool canEnter(double x, double y, double ground, double level) const
    {
        return x >= west + .7 && x <= east - .7 && y >= south + .7 && y <= north - .7 &&
            std::isfinite(ground) && ground < level - .19 && depth(x, y) > .19;
    }

    // Signed unit grid. Keep the wave sampling dense around the moving observer.
    static double axis(double grid, double focus, double low, double high)
    {
        const double centre = std::clamp(focus, low, high);
        const double extent = std::abs((grid < 0 ? low : high) - centre);
        const double dense = std::min(extent, 36.0);
        const double t = std::max(std::abs(grid) - .58, 0.0) / .42;
        return centre + grid * dense + std::copysign((extent - dense) * t * t * t * t, grid);
    }

    Vector uv(double x, double y) const
    {
        return { (.5 + (columns - 1) * (x - west) / (east - west)) / columns,
            (.5 + (rows - 1) * (y - south) / (north - south)) / rows };
    }
};

inline double smooth(double low, double high, double value)
{
    const double t = std::clamp((value - low) / (high - low), 0.0, 1.0);
    return t * t * (3 - 2 * t);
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
    double east, double north, const std::array<double, 7>* bed = nullptr,
    double depth = std::numeric_limits<double>::infinity())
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
    if (bed) depth = std::min(depth, (*bed)[0]);
    return profile.waterLevel + offset * (total > 0 ? std::min(1.0, std::max(0.0, depth) * .39 / total) : 1);
}

inline double regionalWater(const Profile& profile, const std::array<Wave, 3>& bands, const State& state,
    double east, double north, const Coast& coast, double depth)
{
    if (depth <= 0) return profile.waterLevel;
    const double blend = coast.valid() ? smooth(.4, .5, std::max(std::abs(east), std::abs(north)) / coast.span) : 1;
    const double offshore = water(profile, bands, state, east, north, nullptr, depth);
    if (blend >= 1) return offshore;
    const auto bed = nearshore(coast, east, north);
    return lerp(water(profile, bands, state, east, north, &bed, depth), offshore, blend);
}

inline double wake(Vector relative, Vector velocity)
{
    const double speed = std::hypot(velocity.east, velocity.north);
    if (speed <= .34) return 0;
    const double aft = -(relative.east * velocity.east + relative.north * velocity.north) / speed;
    const double across = std::abs(relative.east * velocity.north - relative.north * velocity.east) / speed;
    const double trail = std::abs(across - .54 - aft * .33);
    return smooth(.34, 2.6, speed) * smooth(-.7, .4, aft) * (1 - smooth(0, std::min(24.0, speed * 3.7), aft))
        * (1 - smooth(0, .37 + std::max(aft, 0.0) * .06, trail));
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
