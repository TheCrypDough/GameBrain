using System;

namespace GameBrain.EnvironmentKit
{
    [Serializable]
    public sealed class FlightScene
    {
        public FlightCourse flight;
    }

    [Serializable]
    public sealed class FlightCourse
    {
        public string title, pace;
        public double seconds, speed, radius, west, south, east, north;
        public FlightGate[] gates;
        public Keyframe[] alternate;
    }

    [Serializable]
    public sealed class FlightGate
    {
        public double east, north;
    }

    public enum FlightStatus { Ready, Running, Finished, Expired }

    // World units are metres east and north of launch, independent of the engine's axes.
    public sealed class FlightRun
    {
        public double East, North, EastSpeed, NorthSpeed, Elapsed;
        public int Reached;
        public FlightStatus Status;

        public void Advance(FlightCourse course, double east, double north, double windEast, double windNorth, double duration)
        {
            if (Status == FlightStatus.Ready && (east != 0 || north != 0)) Status = FlightStatus.Running;
            if (Status != FlightStatus.Running) return;
            double scale = course.speed / Math.Max(1, Math.Sqrt(east * east + north * north));
            double drift = course.speed * .19 / Math.Max(25, Math.Sqrt(windEast * windEast + windNorth * windNorth));
            while (duration > 0 && Status == FlightStatus.Running)
            {
                double dt = Math.Min(1.0 / 90, Math.Min(duration, course.seconds - Elapsed));
                double blend = 1 - Math.Exp(-6 * dt);
                EastSpeed += (east * scale + windEast * drift - EastSpeed) * blend;
                NorthSpeed += (north * scale + windNorth * drift - NorthSpeed) * blend;
                East = Math.Max(course.west, Math.Min(course.east, East + dt * EastSpeed));
                North = Math.Max(course.south, Math.Min(course.north, North + dt * NorthSpeed));
                Elapsed += dt;
                duration -= dt;
                FlightGate gate = course.gates[Reached];
                double x = gate.east - East, y = gate.north - North;
                if (x * x + y * y <= course.radius * course.radius && ++Reached == course.gates.Length)
                    Status = FlightStatus.Finished;
                if (Elapsed >= course.seconds && Status == FlightStatus.Running) Status = FlightStatus.Expired;
            }
        }
    }
}
