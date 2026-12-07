using System;
using System.Buffers.Binary;
using System.Numerics;

namespace GameBrain.FittingKit
{
    [Serializable]
    public sealed class FittingData
    {
        [Serializable] public struct Link { public int a, b; public float length, compliance; }
        [Serializable] public struct Anchor { public int point; public int[] face; public float[] weight, offset; }
        [Serializable] public struct Branch { public int left, right; public int[] faces; }
        [Serializable] public struct Body { public int frames, vertices, fps; public int[] triangles; }
        [Serializable] public struct Fabric { public float density, absorption, wetGain; }
        [Serializable] public sealed class Mount { public float scale, centreHeight; public float[] origin, deck; }

        public int schema;
        public float[] positions, area;
        public int[] triangles;
        public Link[] links;
        public Anchor[] anchors;
        public Branch[] tree;
        public Body body;
        public Fabric fabric;
        public Mount mount;
        public bool IsMounted => mount?.origin != null && mount.origin.Length != 0;
    }

    public struct GarmentMountMotion
    {
        private Vector3 previousPoint;
        private int samples;
        public Vector3 Velocity { get; private set; }
        public Vector3 Acceleration { get; private set; }

        public void Sample(Vector3 worldPoint, float delta)
        {
            if (delta <= 0) return;
            Vector3 velocity = samples != 0 ? (worldPoint - previousPoint) / delta : Vector3.Zero;
            if (samples >= 2)
            {
                Vector3 change = (velocity - Velocity) / delta;
                if (change.LengthSquared() > 24 * 24) change = Vector3.Normalize(change) * 24;
                Acceleration = Vector3.Lerp(Acceleration, change, 1 - MathF.Exp(-12 * delta));
            }
            samples = Math.Min(samples + 1, 2);
            previousPoint = worldPoint;
            Velocity = velocity;
        }
    }

    public sealed class FittingModel
    {
        public const double Step = 1.0 / 120.0;
        private const int Iterations = 6;
        private readonly FittingData data;
        private readonly MovingBody body;
        private readonly Vector3[] rest, previous, velocity, force, normals;
        private readonly int[] movable;
        private readonly float[] inverseMass, lambda;
        private readonly bool[] contact;
        private readonly float worldScale;
        private double carry;

        public Vector3[] Points { get; }
        public Vector3[] BodyPoints => body.Points;
        public float Wetness { get; private set; }
        public int Contacts { get; private set; }
        public bool BodyMoving { get => body.Moving; set => body.Moving = value; }

        public FittingModel(FittingData data, byte[] motion)
        {
            this.data = data;
            if (data.schema != 1 || data.positions.Length % 3 != 0 || data.area.Length != data.positions.Length / 3)
                throw new ArgumentException("The prepared fitting geometry is incomplete.");
            worldScale = data.IsMounted ? data.mount.scale : 1;
            if (data.IsMounted && (!(worldScale >= .15f && worldScale <= 1) || data.mount.origin.Length != 3 || data.mount.deck?.Length != 6))
                throw new ArgumentException("The saved fitting mount is incomplete.");
            body = new MovingBody(data, motion, worldScale);
            int count = data.area.Length;
            rest = new Vector3[count];
            Points = new Vector3[count];
            previous = new Vector3[count];
            velocity = new Vector3[count];
            force = new Vector3[count];
            normals = new Vector3[count];
            inverseMass = new float[count];
            lambda = new float[data.links.Length];
            contact = new bool[count];
            var pins = new bool[count];
            foreach (var anchor in data.anchors) pins[anchor.point] = true;
            movable = new int[count - data.anchors.Length];
            for (int i = 0, active = 0; i < count; i++)
            {
                rest[i] = Triple(data.positions, i * 3);
                if (!pins[i]) movable[active++] = i;
            }
            Reset();
        }

        public void Reset(float rain = 0)
        {
            Wetness = Math.Clamp(rain / 62, 0, 1);
            carry = 0;
            Contacts = 0;
            Array.Copy(rest, Points, Points.Length);
            Array.Clear(velocity, 0, velocity.Length);
            body.Pose(0, Points, true);
            foreach (int i in movable) body.Project(ref Points[i]);
        }

        public bool Advance(double delta, Vector3 wind, Vector3 gravity, float rain)
        {
            carry += Math.Clamp(delta, 0, .075);
            bool stepped = false;
            while (carry + 1e-9 >= Step)
            {
                carry -= Step;
                Substep(wind, gravity, rain);
                stepped = true;
            }
            return stepped;
        }

        private void Substep(Vector3 wind, Vector3 gravity, float rain)
        {
            const float dt = (float)Step;
            float target = Math.Clamp(rain / 62, 0, 1);
            float absorption = target > Wetness ? data.fabric.absorption : .12f;
            Wetness += (target - Wetness) * (1 - MathF.Exp(-absorption * dt));
            float density = data.fabric.density * (1 + data.fabric.wetGain * Wetness);
            float loss = MathF.Exp(-(1.9f + Wetness * .75f) * dt);
            body.Pose(Step, Points, false);
            AccumulateNormals(Points, data.triangles, normals);
            foreach (int i in movable)
            {
                Vector3 normal = Unit(normals[i]);
                Vector3 flow = Limit(wind - velocity[i] * worldScale, 31);
                float incidence = Vector3.Dot(normal, flow);
                force[i] = Limit(normal * (.44f * incidence * MathF.Abs(incidence) / density) + flow * (.077f * flow.Length() / density), 36);
                inverseMass[i] = 1 / (data.area[i] * worldScale * worldScale * density);
                previous[i] = Points[i];
            }
            foreach (int i in movable)
            {
                velocity[i] = velocity[i] * loss + (force[i] + gravity) * (dt / worldScale);
                Points[i] += velocity[i] * dt;
            }
            Array.Clear(contact, 0, contact.Length);
            Array.Clear(lambda, 0, lambda.Length);
            for (int pass = 0; pass < Iterations; pass++)
            {
                for (int i = 0; i < data.links.Length; i++)
                {
                    var link = data.links[i];
                    Vector3 edge = Points[link.a] - Points[link.b];
                    float distance = edge.Length(), massA = inverseMass[link.a], massB = inverseMass[link.b];
                    if (distance < 1e-7f || massA + massB == 0) continue;
                    float alpha = link.compliance / (dt * dt);
                    float correction = (link.length - distance - alpha * lambda[i]) / (massA + massB + alpha);
                    lambda[i] += correction;
                    Points[link.a] += edge * (massA * correction / distance);
                    Points[link.b] -= edge * (massB * correction / distance);
                }
                if (pass == 0 || pass == Iterations - 1)
                    foreach (int i in movable) contact[i] |= body.Project(ref Points[i]);
            }
            Contacts = 0;
            foreach (int i in movable)
            {
                if (contact[i]) Contacts++;
                velocity[i] = Limit((Points[i] - previous[i]) * ((contact[i] ? .76f : 1) / dt), 12 / worldScale);
            }
        }

        public Vector3[] SurfaceNormals()
        {
            AccumulateNormals(Points, data.triangles, normals);
            return normals;
        }

        public static void AccumulateNormals(Vector3[] points, int[] triangles, Vector3[] output)
        {
            Array.Clear(output, 0, output.Length);
            for (int i = 0; i < triangles.Length; i += 3)
            {
                int a = triangles[i], b = triangles[i + 1], c = triangles[i + 2];
                Vector3 normal = Vector3.Cross(points[b] - points[a], points[c] - points[a]);
                output[a] += normal;
                output[b] += normal;
                output[c] += normal;
            }
        }

        internal static Vector3 Triple(float[] values, int start) => new Vector3(values[start], values[start + 1], values[start + 2]);
        private static Vector3 Unit(Vector3 vector) => vector.LengthSquared() > 1e-20f ? Vector3.Normalize(vector) : Vector3.Zero;
        private static Vector3 Limit(Vector3 vector, float limit) => vector.LengthSquared() > limit * limit ? Vector3.Normalize(vector) * limit : vector;

        private sealed class MovingBody
        {
            private readonly FittingData data;
            private readonly float[] samples;
            private readonly Bounds[] bounds;
            private readonly double duration;
            private readonly float contactRange, thickness;
            private readonly Bounds? deck;
            private double clock, lastTime = -1;
            private float nearestDistance;
            private Vector3 nearest, nearestNormal;

            public Vector3[] Points { get; }
            public bool Moving = true;

            public MovingBody(FittingData data, byte[] bytes, float scale)
            {
                this.data = data;
                if (data.body.fps != 30 || data.body.frames < 2 || data.tree.Length == 0 || bytes.Length != data.body.frames * data.body.vertices * 12)
                    throw new ArgumentException("The sampled body motion is incomplete.");
                Points = new Vector3[data.body.vertices];
                duration = (data.body.frames - 1) / 30.0;
                bounds = new Bounds[data.tree.Length];
                contactRange = .15f / scale;
                thickness = .004f / scale;
                if (data.IsMounted) deck = new Bounds(Triple(data.mount.deck, 0), Triple(data.mount.deck, 3));
                samples = new float[bytes.Length / 4];
                for (int i = 0; i < samples.Length; i++)
                    samples[i] = BitConverter.Int32BitsToSingle(BinaryPrimitives.ReadInt32LittleEndian(bytes.AsSpan(i * 4, 4)));
            }

            public void Pose(double dt, Vector3[] cloth, bool reset)
            {
                if (reset) clock = 0;
                else if (Moving) clock = (clock + dt) % (2 * duration);
                double time = Math.Min(clock, 2 * duration - clock);
                if (time == lastTime && !reset) return;
                lastTime = time;
                double frame = time * 30;
                int from = Math.Min((int)frame, data.body.frames - 2), stride = Points.Length * 3;
                float blend = (float)(frame - from);
                for (int i = 0; i < Points.Length; i++)
                {
                    int index = from * stride + i * 3;
                    Points[i] = Vector3.Lerp(Triple(samples, index), Triple(samples, index + stride), blend);
                }
                Refit();
                foreach (var anchor in data.anchors)
                {
                    Vector3 a = Points[anchor.face[0]], b = Points[anchor.face[1]], c = Points[anchor.face[2]];
                    Vector3 tangent = Unit(b - a), normal = Unit(Vector3.Cross(tangent, c - a));
                    cloth[anchor.point] = a * anchor.weight[0] + b * anchor.weight[1] + c * anchor.weight[2] +
                        tangent * anchor.offset[0] + Vector3.Cross(normal, tangent) * anchor.offset[1] + normal * anchor.offset[2];
                }
            }

            private void Refit()
            {
                for (int i = data.tree.Length - 1; i >= 0; i--)
                {
                    var branch = data.tree[i];
                    if (branch.faces == null || branch.faces.Length == 0)
                    {
                        var left = bounds[branch.left];
                        var right = bounds[branch.right];
                        bounds[i] = new Bounds(Vector3.Min(left.Min, right.Min), Vector3.Max(left.Max, right.Max));
                    }
                    else
                    {
                        Vector3 minimum = Points[data.body.triangles[branch.faces[0] * 3]], maximum = minimum;
                        foreach (int face in branch.faces)
                        {
                            for (int vertex = 0; vertex < 3; vertex++)
                            {
                                Vector3 point = Points[data.body.triangles[face * 3 + vertex]];
                                minimum = Vector3.Min(minimum, point);
                                maximum = Vector3.Max(maximum, point);
                            }
                        }
                        bounds[i] = new Bounds(minimum, maximum);
                    }
                }
            }

            public bool Project(ref Vector3 point)
            {
                nearestDistance = contactRange * contactRange;
                nearestNormal = Vector3.Zero;
                Search(0, point, bounds[0].Distance(point));
                float penetration = thickness - Vector3.Dot(point - nearest, nearestNormal);
                bool contact = nearestNormal != Vector3.Zero && penetration > 0;
                if (contact) point += nearestNormal * penetration;
                if (!deck.HasValue) return contact;
                var box = deck.Value;
                var low = point - box.Min;
                var high = box.Max - point;
                var depth = Vector3.Min(low, high);
                if (depth.X < 0 || depth.Y < 0 || depth.Z < 0) return contact;
                if (depth.Y <= depth.X && depth.Y <= depth.Z) point.Y = low.Y < high.Y ? box.Min.Y - thickness : box.Max.Y + thickness;
                else if (depth.X <= depth.Z) point.X = low.X < high.X ? box.Min.X - thickness : box.Max.X + thickness;
                else point.Z = low.Z < high.Z ? box.Min.Z - thickness : box.Max.Z + thickness;
                return true;
            }

            private void Search(int node, Vector3 point, float distance)
            {
                if (distance >= nearestDistance) return;
                var branch = data.tree[node];
                if (branch.faces == null || branch.faces.Length == 0)
                {
                    int left = branch.left, right = branch.right;
                    float dl = bounds[left].Distance(point), dr = bounds[right].Distance(point);
                    if (dl <= dr) { Search(left, point, dl); Search(right, point, dr); }
                    else { Search(right, point, dr); Search(left, point, dl); }
                    return;
                }
                foreach (int face in branch.faces)
                {
                    int i = face * 3;
                    Consider(point, Points[data.body.triangles[i]], Points[data.body.triangles[i + 1]], Points[data.body.triangles[i + 2]]);
                }
            }

            private void Consider(Vector3 point, Vector3 a, Vector3 b, Vector3 c)
            {
                Vector3 ab = b - a, ac = c - a, normal = Unit(Vector3.Cross(ab, ac));
                if (normal == Vector3.Zero) return;
                Vector3 candidate = point - normal * Vector3.Dot(point - a, normal);
                Vector3 fromA = candidate - a;
                float u = Vector3.Dot(Vector3.Cross(fromA, ac), normal);
                float v = Vector3.Dot(Vector3.Cross(ab, fromA), normal);
                if (u < 0 || v < 0 || u + v > Vector3.Dot(Vector3.Cross(ab, ac), normal))
                {
                    candidate = Segment(point, a, b);
                    Vector3 edge = Segment(point, b, c);
                    if (Vector3.DistanceSquared(point, edge) < Vector3.DistanceSquared(point, candidate)) candidate = edge;
                    edge = Segment(point, c, a);
                    if (Vector3.DistanceSquared(point, edge) < Vector3.DistanceSquared(point, candidate)) candidate = edge;
                }
                float distance = Vector3.DistanceSquared(point, candidate);
                if (distance >= nearestDistance) return;
                nearestDistance = distance;
                nearest = candidate;
                nearestNormal = normal;
            }

            private static Vector3 Segment(Vector3 point, Vector3 a, Vector3 b)
            {
                Vector3 edge = b - a;
                return a + edge * Math.Clamp(Vector3.Dot(point - a, edge) / Math.Max(edge.LengthSquared(), 1e-20f), 0, 1);
            }

            private readonly struct Bounds
            {
                public readonly Vector3 Min, Max;
                public Bounds(Vector3 min, Vector3 max) { Min = min; Max = max; }
                public float Distance(Vector3 point) => Vector3.DistanceSquared(point, Vector3.Clamp(point, Min, Max));
            }
        }
    }
}
