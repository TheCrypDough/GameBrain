using System;
using System.Security.Cryptography;

namespace GameBrain.EnvironmentKit
{
    [Serializable]
    public sealed class EnvironmentProfile
    {
        public int schema, seed;
        public double waterLevel;
        public Keyframe[] keyframes;
        public StormSettings storm;
    }

    [Serializable]
    public sealed class Keyframe
    {
        public double at, windEast, windNorth, gust, rain, visibility, waveHeight, currentEast, currentNorth;
    }

    [Serializable]
    public sealed class StormSettings
    {
        public double @base, depth, clearCoverage;
        public bool thunder;
    }

    [Serializable]
    public sealed class TrafficPlan
    {
        public int count, perRoute;
        public float scale;
        public CityLoop[] routes;

        public static double Clock(Keyframe[] keys, double seconds)
        {
            double clock = 0;
            for (int i = 1; i < keys.Length; i++)
            {
                var a = keys[i-1];
                var b = keys[i];
                double dt = Math.Min(seconds, b.at) - a.at;
                double end = a.rain + (b.rain - a.rain) * dt / (b.at - a.at);
                double low = Math.Min(a.rain, end) / 46, high = Math.Max(a.rain, end) / 46;
                double wet = high <= 1 ? (low + high) / 2 : low >= 1 ? 1 : 1 - (1-low)*(1-low) / (2*(high-low));
                clock += dt * (1 - .38 * wet);
                if (seconds <= b.at) return clock;
            }
            var last = keys[keys.Length - 1];
            return clock + (seconds - last.at) * (1 - .38 * Math.Min(1, last.rain / 46));
        }
    }

    [Serializable]
    public sealed class CityLoop
    {
        public double phase;
        public double[] points;

        public (double East, double Up, double South) Sample(double seconds)
        {
            int low = 0, high = points.Length / 4 - 1;
            double period = points[high * 4];
            double t = seconds - Math.Floor(seconds / period) * period;
            while (high - low > 1)
            {
                int mid = (low + high) / 2;
                if (points[mid * 4] <= t) low = mid;
                else high = mid;
            }
            int j = low * 4;
            double ratio = (t - points[j]) / (points[j+4] - points[j]);
            double At(int i) => points[j+i] + ratio * (points[j+i+4] - points[j+i]);
            return (At(1), At(2), At(3));
        }
    }

    [Serializable]
    public sealed class SceneData
    {
        public string title, credit, rights;
        public double east, north, up, waterWidth, waterLength, west, south, right, top, highest;
        public int coastalSamples;
        public int regionalColumns, regionalRows;
        public string regionalSha256;
        public double coastalSpan;
        public bool mapped, storm, fittedOperator;
        public TileData[] tiles;
        public TrafficPlan traffic;
        public PlantData[] plants;
        public OverviewData overview;
    }

    [Serializable]
    public sealed class OverviewData
    {
        public string file;
        public OverviewTile[] tiles;
    }

    [Serializable]
    public sealed class OverviewTile
    {
        public string model, node;
    }

    [Serializable]
    public sealed class TileData
    {
        public string model;
        public float west, south, east, north;
        public bool keep;
        public bool visualOnly;
    }

    [Serializable]
    public sealed class PlantData
    {
        public int kind, tile;
        public float east, north, up, height, yaw;
    }

    public struct WeatherState
    {
        public double Time, WindEast, WindNorth, BaseWindEast, BaseWindNorth, Gust, Rain, Visibility, WaveHeight, WindChop;
        public double CurrentEast, CurrentNorth, DriftEast, DriftNorth, WindDriftEast, WindDriftNorth;
    }

    public readonly struct Wave
    {
        public readonly double Share, East, North, Number, Speed, Phase;

        public Wave(double share, double east, double north, double number, double speed, double phase)
        {
            Share = share;
            East = east;
            North = north;
            Number = number;
            Speed = speed;
            Phase = phase;
        }
    }

    public readonly struct Strike
    {
        public readonly double Time, East, North, Up, Tilt, Strength;

        public Strike(double time, double east, double north, double up, double tilt, double strength)
        {
            Time = time;
            East = east;
            North = north;
            Up = up;
            Tilt = tilt;
            Strength = strength;
        }
    }

    public sealed class CoastalField
    {
        public readonly int Samples;
        public readonly double Span;
        public readonly float[] Phase, Gain;

        public CoastalField(byte[] bytes, int samples, double span)
        {
            if (samples < 2 || samples > 129 || span < 24 || span > 512 || bytes.Length != samples * samples * 32)
                throw new ArgumentException("Invalid coastal wave field.");
            Samples = samples;
            Span = span;
            Phase = new float[samples * samples * 4];
            Gain = new float[Phase.Length];
            Buffer.BlockCopy(bytes, 0, Phase, 0, Phase.Length * sizeof(float));
            Buffer.BlockCopy(bytes, Phase.Length * sizeof(float), Gain, 0, Phase.Length * sizeof(float));
        }

        public void At(double east, double north, double[] result)
        {
            double x = EnvironmentModel.Clamp(east / Span + 0.5, 0, 1) * (Samples - 1);
            double y = EnvironmentModel.Clamp(north / Span + 0.5, 0, 1) * (Samples - 1);
            int left = (int)x, bottom = (int)y, right = Math.Min(left + 1, Samples - 1), top = Math.Min(bottom + 1, Samples - 1);
            for (int i = 0; i < 7; i++)
            {
                float[] plane = i < 4 ? Phase : Gain;
                int component = i % 4;
                double a = EnvironmentModel.Lerp(plane[(bottom * Samples + left) * 4 + component],
                    plane[(bottom * Samples + right) * 4 + component], x - left);
                double b = EnvironmentModel.Lerp(plane[(top * Samples + left) * 4 + component],
                    plane[(top * Samples + right) * 4 + component], x - left);
                result[i] = EnvironmentModel.Lerp(a, b, y - bottom);
            }
        }
    }

    public sealed class RegionalField
    {
        public readonly int Columns, Rows;
        public readonly double West, South, East, North;
        public readonly float[] Depths;

        public RegionalField(byte[] bytes, SceneData layout)
        {
            Columns = layout.regionalColumns;
            Rows = layout.regionalRows;
            West = layout.west;
            South = layout.south;
            East = layout.right;
            North = layout.top;
            if (Columns < 2 || Columns > 2048 || Rows < 2 || Rows > 2048 ||
                !(West < 0 && South < 0 && East > 0 && North > 0) || double.IsInfinity(East - West + North - South) ||
                bytes == null || bytes.Length != Columns * Rows * sizeof(float) || !BitConverter.IsLittleEndian)
                throw new ArgumentException("Invalid regional water field.");
            using (var sha = SHA256.Create())
            {
                var hash = BitConverter.ToString(sha.ComputeHash(bytes)).Replace("-", "");
                if (!string.Equals(hash, layout.regionalSha256, StringComparison.OrdinalIgnoreCase))
                    throw new ArgumentException("Regional water differs from the pinned terrain.");
            }
            Depths = new float[Columns * Rows];
            Buffer.BlockCopy(bytes, 0, Depths, 0, bytes.Length);
            foreach (float depth in Depths)
                if (float.IsNaN(depth) || float.IsInfinity(depth)) throw new ArgumentException("Invalid regional depth.");
            if (Depth(0, 0) < .69999) throw new ArgumentException("Regional water does not cover the launch point.");
        }

        public double Depth(double east, double north)
        {
            double x = (east - West) / (East - West) * (Columns - 1);
            double y = (north - South) / (North - South) * (Rows - 1);
            if (!(x >= 0 && x <= Columns - 1 && y >= 0 && y <= Rows - 1)) return 0;
            int left = (int)x, bottom = (int)y, right = Math.Min(left + 1, Columns - 1), top = Math.Min(bottom + 1, Rows - 1);
            double At(int row) => EnvironmentModel.Lerp(Depths[row * Columns + left], Depths[row * Columns + right], x - left);
            return EnvironmentModel.Lerp(At(bottom), At(top), y - bottom);
        }

        public bool CanEnter(double east, double north, double ground, double level) =>
            east >= West + .7 && east <= East - .7 && north >= South + .7 && north <= North - .7 &&
            ground > double.NegativeInfinity && ground < level - .19 && Depth(east, north) > .19;
    }

    public static class EnvironmentModel
    {
        public const double Tau = Math.PI * 2;
        public const double StrikePeriod = 8;
        private const long RandomModulus = 2147483647;

        public static double Clamp(double value, double low, double high) => Math.Max(low, Math.Min(high, value));
        public static double Lerp(double a, double b, double ratio) => a + (b - a) * ratio;

        public static WeatherState Sample(EnvironmentProfile profile, double seconds)
        {
            Keyframe[] keys = profile.keyframes;
            double time = Math.Max(0, seconds);
            double keyTime = Math.Min(time, keys[keys.Length - 1].at);
            int index = 0;
            while (keys[index].at < keyTime) index++;
            Keyframe left = keys[Math.Max(0, index - 1)], right = keys[index];
            double ratio = index == 0 ? 0 : (keyTime - left.at) / (right.at - left.at);
            double east = Lerp(left.windEast, right.windEast, ratio), north = Lerp(left.windNorth, right.windNorth, ratio);
            double gustStrength = Lerp(left.gust, right.gust, ratio);
            double speed = Math.Sqrt(east * east + north * north), phase = profile.seed % 997 / 997.0 * Tau;
            double scale = (0.5 + 0.3 * Math.Sin(time * 1.4 + phase) + 0.2 * Math.Sin(time * 2.7 + phase * 2))
                * gustStrength / Math.Max(speed, 1.5);
            double currentEast = Lerp(left.currentEast, right.currentEast, ratio), currentNorth = Lerp(left.currentNorth, right.currentNorth, ratio);
            double waveHeight = Lerp(left.waveHeight, right.waveHeight, ratio), remainder = time - keyTime;
            var state = new WeatherState {
                Time = time, BaseWindEast = east, BaseWindNorth = north, Gust = gustStrength, WindEast = east * (1 + scale),
                WindNorth = north * (1 + scale), Rain = Lerp(left.rain, right.rain, ratio), Visibility = Lerp(left.visibility, right.visibility, ratio),
                WaveHeight = waveHeight, WindChop = waveHeight * 0.17 * Math.Min((speed * (1 + scale)) / 25, 1),
                CurrentEast = currentEast, CurrentNorth = currentNorth, DriftEast = remainder * currentEast, DriftNorth = remainder * currentNorth,
                WindDriftEast = remainder * east, WindDriftNorth = remainder * north
            };
            for (int i = 1; i <= index; i++)
            {
                var start = keys[i - 1];
                var end = keys[i];
                double elapsed = Math.Min(end.at, keyTime) - start.at;
                double midpoint = elapsed / (end.at - start.at) * 0.5;
                state.DriftEast += elapsed * Lerp(start.currentEast, end.currentEast, midpoint);
                state.DriftNorth += elapsed * Lerp(start.currentNorth, end.currentNorth, midpoint);
                state.WindDriftEast += elapsed * Lerp(start.windEast, end.windEast, midpoint);
                state.WindDriftNorth += elapsed * Lerp(start.windNorth, end.windNorth, midpoint);
            }
            return state;
        }

        public static (double East, double North) LocalWind(int seed, WeatherState state, double east, double north)
        {
            double x = east - state.WindDriftEast, y = north - state.WindDriftNorth;
            double phase = seed % 997 / 997.0 * Tau;
            double front = Tau * (.85 * x + .53 * y) / 43 + phase;
            double eddy = Tau * (-.39 * x + .92 * y) / 16 - phase;
            double surge = .5 + .35 * Math.Sin(front) + .15 * Math.Sin(eddy);
            double baseEast = state.BaseWindEast, baseNorth = state.BaseWindNorth;
            double scale = state.Gust / Math.Max(Math.Sqrt(baseEast * baseEast + baseNorth * baseNorth), 1.5);
            double sideways = .24 * scale * surge * Math.Sin(eddy);
            return (baseEast * (1 + surge * scale) - baseNorth * sideways, baseNorth * (1 + surge * scale) + baseEast * sideways);
        }

        public static Wave[] Waves(int seed, double originEast, double originNorth)
        {
            Wave Band(int index, double share, double wavelength, double speed, double offset)
            {
                double angle = seed % 360 / 360.0 * Tau + offset;
                double east = Math.Cos(angle), north = Math.Sin(angle), number = Tau / wavelength;
                double phase = ((seed + 53.0 * index) % 997) / 997 * Tau + number * (east * originEast + north * originNorth);
                return new Wave(share, east, north, number, speed, ((phase % Tau) + Tau) % Tau);
            }
            return new[] { Band(0, .56, 7.5, 1.7, .16), Band(1, .30, 4.2, 2.5, .93), Band(2, .14, 2.1, 3.6, -.62) };
        }

        public static double Water(double waterLevel, Wave[] waves, WeatherState state, double east, double north,
            CoastalField coast = null, double[] bed = null, RegionalField region = null)
        {
            double depth = region?.Depth(east, north) ?? double.PositiveInfinity;
            if (depth <= 0) return waterLevel;
            double t = coast == null ? 1 : region == null ? 0 :
                Clamp((Math.Max(Math.Abs(east), Math.Abs(north)) / coast.Span - .4) * 10, 0, 1);
            double near = t < 1 ? Displacement(waves, state, east, north, coast, bed, depth) : 0;
            double far = t > 0 ? Displacement(waves, state, east, north, null, null, depth) : 0;
            return waterLevel + Lerp(near, far, t * t * (3 - 2 * t));
        }

        private static double Displacement(Wave[] waves, WeatherState state, double east, double north,
            CoastalField coast, double[] bed, double depth)
        {
            if (coast != null)
            {
                bed ??= new double[7];
                coast.At(east, north, bed);
                depth = Math.Min(depth, bed[0]);
            }
            double displacement = 0, total = 0;
            for (int i = 0; i < waves.Length; i++)
            {
                Wave band = waves[i];
                double phase = band.Number * (band.East * (east - state.DriftEast) + band.North * (north - state.DriftNorth))
                    - state.Time * band.Speed + band.Phase + (coast == null ? 0 : bed[i + 1]);
                double amplitude = (state.WaveHeight * band.Share + (i == 2 ? state.WindChop : 0)) * (coast == null ? 1 : bed[i + 4]) / 2;
                total += amplitude;
                displacement += amplitude * Math.Sin(phase);
            }
            if (total > 0) displacement *= Math.Min(1, Math.Max(0, depth) * .39 / total);
            return displacement;
        }

        public static double Cover(StormSettings storm, WeatherState state) => Lerp(storm.clearCoverage, 1, Clamp(state.Rain / 54, 0, 1));

        public static Strike? Lightning(EnvironmentProfile profile, long ordinal)
        {
            if (profile.storm == null || !profile.storm.thunder || ordinal < 0) return null;
            long value = (profile.seed + (ordinal % RandomModulus) * 104729) % (RandomModulus - 1) + 1;
            double Draw()
            {
                value = (value * 48271) % RandomModulus;
                return (double)value / RandomModulus;
            }
            double time = ordinal * StrikePeriod + 1.1 + 4 * Draw();
            double angle = Draw() * Tau, radius = 240 + 840 * Draw(), tilt = Draw() * Tau;
            double rain = Sample(profile, time).Rain;
            if (rain < 8) return null;
            return new Strike(time, radius * Math.Cos(angle), radius * Math.Sin(angle),
                profile.storm.@base + profile.storm.depth * .38, tilt, Clamp(rain / 32, .24, 1));
        }

        public static double Flash(Strike? strike, double time)
        {
            if (!strike.HasValue) return 0;
            double age = time - strike.Value.Time;
            if (age < 0 || age >= .48) return 0;
            return strike.Value.Strength * (Math.Exp(-age * 23) + Math.Max(0, 1 - Math.Abs(age - .16) * 21) * .45);
        }
    }
}
