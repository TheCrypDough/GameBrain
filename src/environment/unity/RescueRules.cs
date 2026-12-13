using System;
using static System.Math;

namespace GameBrain.EnvironmentKit
{
    [Serializable] public sealed class RaftPoint { public double x, z; }
    [Serializable] public sealed class RescueChart
    {
        public RaftPoint[] rafts;
        public double pickupRadius, pickupSpeed, alongsideSeconds;
        public bool moored, buildings;
        public Keyframe[] alternate;
    }
    [Serializable] public sealed class RescueScene { public RescueChart rescue; }

    // Integrate in chart metres (+x east, +z south). Only the stage converts
    // to Unity axes. Six independent hull contacts at 90 Hz match the web boat.
    public sealed class RescueRun
    {
        const double Tick = 1.0 / 90;
        static readonly (double Side, double Aft)[] Stations = {
            (-.48, -1.73), (.48, -1.73), (-.89, 0), (.89, 0), (-.77, 1.73), (.77, 1.73)
        };
        readonly RescueChart chart;
        readonly RegionalField basin;
        readonly byte[] buildings;
        readonly Func<double, double, double> water;
        public readonly RaftPoint[] Rafts;
        public double X, Y, Z, Vx, Vz, Heading, Pitch, Roll, Elapsed, Alongside, Speed;
        double vy, yaw, pitchSpeed, rollSpeed, remainder;
        public bool Grounded, Underway;
        public int Aboard;
        public bool Finished => Aboard == Rafts.Length;
        public RaftPoint Target => Rafts[Min(Aboard, Rafts.Length - 1)];
        public double Distance => Length(Target.x - X, Target.z - Z);
        public double Bearing => Atan2(Target.x - X, Z - Target.z) - Heading;
        static double Length(double x, double y) => Sqrt(x * x + y * y);

        public RescueRun(RescueChart rules, double level, Func<double, double, double> surface,
            RegionalField region = null, byte[] mask = null)
        {
            if (rules.rafts == null || rules.rafts.Length < 1 || rules.rafts.Length > 6 ||
                rules.moored != (region != null) || rules.buildings != (mask != null) ||
                rules.buildings && (!rules.moored || mask.Length != (361 * 361 + 7) / 8) ||
                !(rules.pickupRadius >= 3 && rules.pickupRadius <= 9 && rules.pickupSpeed >= 1 && rules.pickupSpeed <= 5 &&
                    rules.alongsideSeconds >= .25 && rules.alongsideSeconds <= 2) ||
                Array.Exists(rules.rafts, p => p == null || !(Abs(p.x) <= 180 && Abs(p.z) <= 180)))
                throw new ArgumentException("Missing rescue chart or coastal data.");
            chart = rules;
            water = surface;
            basin = region;
            buildings = mask;
            Rafts = Array.ConvertAll(chart.rafts, p => new RaftPoint { x = p.x, z = p.z });
            Y = level + .17;
            if (chart.moored) Heading = Bearing;
        }

        bool Afloat(double x, double z)
        {
            if (x < basin.West + .7 || x >= basin.East - .7 || -z <= basin.South + .7 || -z > basin.North - .7) return false;
            if (buildings != null && Abs(x) <= 180 && Abs(z) <= 180)
            {
                int cell = ((int)Floor(z + .5) + 180) * 361 + (int)Floor(x + .5) + 180;
                if ((buildings[cell >> 3] & (1 << (cell & 7))) != 0) return false;
            }
            return basin.Depth(x, -z) > .3;
        }

        bool Fits(double x, double z, double angle)
        {
            if (!Afloat(x, z)) return false;
            double s = Sin(angle), c = Cos(angle);
            foreach (var (side, aft) in Stations)
                if (!Afloat(x + c * side - s * aft, z + s * side + c * aft)) return false;
            return true;
        }

        void Integrate(double throttle, double wheel, WeatherState state)
        {
            double s = Sin(Heading), c = Cos(Heading);
            double u = Vx - state.CurrentEast, v = Vz + state.CurrentNorth;
            double ahead = u * s - v * c, across = u * c + v * s;
            double lift = 0, pitchTorque = 0, rollTorque = 0;
            foreach (var (side, aft) in Stations)
            {
                double height = water(X + c * side - s * aft, Z + s * side + c * aft);
                double depth = height - (Y + side * Sin(Roll) - aft * Sin(Pitch) - .40);
                if (depth <= 0) continue;
                double vertical = vy + side * rollSpeed - aft * pitchSpeed;
                double force = Max(0, 9.81 * Min(depth / .23, 3.4) - vertical * 7.8 * Min(1, depth / .23)) / 6;
                lift += force;
                pitchTorque -= aft * force;
                rollTorque += side * force;
            }
            double traction = Min(1, lift / 8);
            double thrust = throttle * (throttle < 0 ? 6 : 11) * traction;
            double drive = thrust - traction * ahead * (.29 + .054 * Abs(ahead));
            double lateral = -traction * across * (3.1 + .27 * Abs(across));
            double airX = state.WindEast - Vx, airZ = -state.WindNorth - Vz;
            double wind = .0016 * Length(airX, airZ);
            Vx += (s * drive + c * lateral + wind * airX) * Tick;
            Vz += (-c * drive + s * lateral + wind * airZ) * Tick;
            double turn = wheel * (ahead < -1 ? -1 : 1) * (.65 + .55 * Min(1, Abs(ahead) / 5));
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
            Speed = chart.moored ? Length(Vx, Vz) : Length(Vx - state.CurrentEast, Vz + state.CurrentNorth);
            vy += (lift - 9.81) * Tick;
            Y += vy * Tick;
            pitchSpeed += (pitchTorque / 2.3 + .24 * thrust - 1.2 * pitchSpeed) * Tick;
            rollSpeed += (rollTorque / .78 - .56 * yaw * ahead - 1.4 * rollSpeed) * Tick;
            Pitch = Max(-.62, Min(.62, Pitch + pitchSpeed * Tick));
            Roll = Max(-.76, Min(.76, Roll + rollSpeed * Tick));
            Elapsed += Tick;
        }

        // Match the browser input vector before applying thrust and steering.
        // The clock and crews wait for the first movement command.
        public void Pilot(double delta, double drive, double steer, WeatherState state)
        {
            if (delta <= 0 || Finished) return;
            double length = Length(drive, steer);
            if (length > 0) Underway = true;
            if (!Underway) { Y = water(X, Z) + .17; return; }
            double scale = Max(1, length);
            Advance(Min(.05, delta), drive / scale, steer / scale, state);
        }

        public void Advance(double delta, double throttle, double wheel, WeatherState state)
        {
            if (Finished || delta <= 0) return;
            delta = Min(.1, delta);
            remainder += delta;
            while (remainder + 1e-10 >= Tick)
            {
                Integrate(throttle, wheel, state);
                remainder -= Tick;
            }
            if (!chart.moored) foreach (var raft in Rafts)
            {
                raft.x += state.CurrentEast * delta;
                raft.z -= state.CurrentNorth * delta;
            }
            Alongside = Distance <= chart.pickupRadius && Speed <= chart.pickupSpeed ? Alongside + delta : 0;
            if (Alongside >= chart.alongsideSeconds) { Aboard++; Alongside = 0; }
        }
    }
}
