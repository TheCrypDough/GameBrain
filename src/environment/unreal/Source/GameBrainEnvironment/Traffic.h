#pragma once

#include "EnvironmentModel.h"

namespace GameBrainTraffic
{
struct Route
{
    std::vector<double> points;
    double phase = 0;

    double period() const { return points[points.size() - 4]; }

    // The source track stores elapsed seconds, then launch-relative east, up and south.
    std::array<double, 3> sample(double seconds) const
    {
        double t = seconds - std::floor(seconds / period()) * period();
        size_t low = 0, high = points.size() / 4 - 1;
        while (high - low > 1)
        {
            size_t mid = (low + high) / 2;
            if (points[mid * 4] <= t) low = mid;
            else high = mid;
        }
        size_t j = low * 4;
        double mix = (t - points[j]) / (points[j+4] - points[j]);
        std::array<double, 3> result{};
        for (int k = 0; k < 3; k++) result[k] = points[j+k+1] + mix * (points[j+k+5] - points[j+k+1]);
        return result;
    }
};

inline double clock(const GameBrainWeather::Profile& weather, double seconds)
{
    auto speed = [](const GameBrainWeather::Frame& key) { return 1 - .38 * std::min(1., key.rain / 46); };
    double time = 0;
    const auto& keys = weather.frames;
    for (size_t i = 1; i < keys.size(); i++)
    {
        const auto& a = keys[i-1];
        const auto& b = keys[i];
        double dt = std::min(seconds, b.at) - a.at;
        time += dt * (speed(a) + .5 * dt / (b.at - a.at) * (speed(b) - speed(a)));
        if (seconds <= b.at) return time;
    }
    return time + (seconds - keys.back().at) * speed(keys.back());
}
}
