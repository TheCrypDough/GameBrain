#pragma once
#include "EnvironmentModel.h"

namespace GameBrainFlight
{
using GameBrainWeather::Vector;

struct Course
{
    double seconds = 0, speed = 0, radius = 0;
    Vector low{}, high{};
    std::vector<Vector> gates;
};

enum class Status { Ready, Running, Finished, Expired };

// Keep the simulation in metres east/north until converting to Unreal centimetres.
struct Run
{
    Vector point{}, velocity{};
    double elapsed = 0;
    std::size_t reached = 0;
    Status status = Status::Ready;

    void advance(const Course& course, Vector input, Vector wind, double duration)
    {
        if (status == Status::Ready && (input.east != 0 || input.north != 0)) status = Status::Running;
        if (status != Status::Running) return;
        const double scale = course.speed / std::max(1.0, std::hypot(input.east, input.north));
        const double drift = course.speed * .19 / std::max(25.0, std::hypot(wind.east, wind.north));
        while (duration > 0 && status == Status::Running)
        {
            const double dt = std::min(1.0 / 90, std::min(duration, course.seconds - elapsed));
            const double blend = 1 - std::exp(-6 * dt);
            velocity.east += (input.east * scale + wind.east * drift - velocity.east) * blend;
            velocity.north += (input.north * scale + wind.north * drift - velocity.north) * blend;
            point.east = std::clamp(point.east + dt * velocity.east, course.low.east, course.high.east);
            point.north = std::clamp(point.north + dt * velocity.north, course.low.north, course.high.north);
            elapsed += dt;
            duration -= dt;
            const Vector gate = course.gates[reached];
            if (std::hypot(point.east - gate.east, point.north - gate.north) <= course.radius && ++reached == course.gates.size())
                status = Status::Finished;
            if (elapsed >= course.seconds && status == Status::Running) status = Status::Expired;
        }
    }
};
}
