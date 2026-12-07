#pragma once

#include <algorithm>
#include <array>
#include <bit>
#include <cmath>
#include <cstddef>
#include <cstdint>
#include <span>
#include <utility>
#include <vector>

namespace GameBrainFitting
{
struct Vector
{
    double x = 0, y = 0, z = 0;
    Vector operator+(Vector b) const { return {x + b.x, y + b.y, z + b.z}; }
    Vector operator-(Vector b) const { return {x - b.x, y - b.y, z - b.z}; }
    Vector operator*(double scale) const { return {x * scale, y * scale, z * scale}; }
    Vector& operator+=(Vector b) { return *this = *this + b; }
    double dot(Vector b) const { return x * b.x + y * b.y + z * b.z; }
    Vector cross(Vector b) const { return {y * b.z - z * b.y, z * b.x - x * b.z, x * b.y - y * b.x}; }
    double squared() const { return dot(*this); }
    double length() const { return std::sqrt(squared()); }
    Vector unit() const { const double size = length(); return size > 1e-10 ? *this * (1 / size) : Vector{}; }
    Vector limit(double max) const { return squared() > max * max ? unit() * max : *this; }
};

struct ImportBasis
{
    std::array<int, 3> axis{};
    std::array<double, 3> sign{};

    Vector decode(Vector value, double scale) const
    {
        const double imported[] = {value.x, value.y, value.z};
        std::array<double, 3> unpacked{};
        for (int i = 0; i < 3; ++i) unpacked[axis[i]] = imported[i] * sign[i] * scale;
        return {unpacked[0], unpacked[1], unpacked[2]};
    }

    bool flipWinding() const
    {
        const int inversions = (axis[0] > axis[1]) + (axis[0] > axis[2]) + (axis[1] > axis[2]);
        // The fitting view adds one reflection from glTF coordinates into Unreal's Z-up frame.
        return (inversions % 2 ? -1.0 : 1.0) * sign[0] * sign[1] * sign[2] > 0;
    }
};

inline bool calibrateProbe(Vector centre, Vector half, ImportBasis& basis)
{
    const double reference[] = {11, 23, -37}, extent[] = {1, 2, 3};
    const double origin[] = {centre.x, centre.y, centre.z}, radii[] = {half.x, half.y, half.z};
    std::array<int, 3> axes{0, 1, 2};
    do
    {
        std::array<double, 3> sign{};
        bool valid = true;
        for (int i = 0; i < 3; ++i)
        {
            const auto source = axes[i];
            sign[i] = origin[i] * reference[source] < 0 ? -1 : 1;
            valid = valid && std::abs(origin[i] - reference[source] * sign[i] * 100) < 1 &&
                std::abs(radii[i] - extent[source] * 100) < 1;
        }
        if (valid) { basis = {axes, sign}; return true; }
    } while (std::next_permutation(axes.begin(), axes.end()));
    return false;
}

struct Triangle { std::array<std::uint32_t, 3> vertices{}; };
struct Link { std::uint32_t a, b; double length, compliance; };
struct Anchor { std::uint32_t point; Triangle face; Vector weight, offset; };
struct Branch { std::uint32_t left, right; std::vector<std::uint32_t> faces; };
struct Fabric { double density, absorption, wetGain; };
struct Mount
{
    double scale = 1, centreHeight = 0;
    Vector origin, deckLow, deckHigh;
    bool enabled = false;
};

struct MountMotion
{
    Vector velocity, acceleration;
    void sample(Vector point, double delta)
    {
        if (delta <= 0) return;
        const Vector previousVelocity = velocity;
        velocity = samples ? (point - lastPoint) * (1 / delta) : Vector{};
        if (samples >= 2)
        {
            const Vector change = ((velocity - previousVelocity) * (1 / delta)).limit(24);
            acceleration += (change - acceleration) * (1 - std::exp(-12 * delta));
        }
        samples = std::min(samples + 1, 2);
        lastPoint = point;
    }
private:
    Vector lastPoint;
    int samples = 0;
};

struct Model
{
    std::vector<Vector> rest, motion;
    std::vector<double> area;
    std::vector<Triangle> triangles, body;
    std::vector<Link> links;
    std::vector<Anchor> anchors;
    std::vector<Branch> tree;
    Fabric fabric{};
    Mount mount{};
    std::uint32_t bodyVertices = 0, frames = 0;
};

class Reader
{
public:
    explicit Reader(std::span<const std::uint8_t> input) : bytes(input) {}
    std::uint32_t integer()
    {
        if (offset + 4 > bytes.size()) { ok = false; return 0; }
        std::uint32_t value = 0;
        for (unsigned i = 0; i < 4; ++i) value |= std::uint32_t(bytes[offset++]) << (i * 8);
        return value;
    }
    double number()
    {
        const float value = std::bit_cast<float>(integer());
        if (!std::isfinite(value)) { ok = false; return 0; }
        return value;
    }
    Vector vector() { return {number(), number(), number()}; }
    Triangle triangle(std::size_t count)
    {
        Triangle value{{integer(), integer(), integer()}};
        for (auto vertex : value.vertices) if (vertex >= count) ok = false;
        return value;
    }
    bool complete() const { return ok && offset == bytes.size(); }
private:
    std::span<const std::uint8_t> bytes;
    std::size_t offset = 0;
    bool ok = true;
};

inline bool readModel(std::span<const std::uint8_t> data, std::span<const std::uint8_t> samples, Model& model)
{
    model = {};
    Reader read(data);
    const auto signature = read.integer();
    if (signature != 0x31464247 && signature != 0x32464247) return false;
    const auto points = read.integer(), cloth = read.integer(), body = read.integer(), links = read.integer();
    const auto anchors = read.integer(), nodes = read.integer();
    model.bodyVertices = read.integer();
    model.frames = read.integer();
    if (points < 4 || points > 2500 || cloth < 1 || cloth > 7500 || body < 4 || body > 10500 || links > 45000 ||
        anchors < 3 || anchors >= points || nodes == 0 || nodes > 2 * body || model.bodyVertices < 4 ||
        model.bodyVertices > 3500 || model.frames < 2 || model.frames > 121 ||
        samples.size() != std::size_t(model.frames) * model.bodyVertices * 12) return false;
    model.fabric = {read.number(), read.number(), read.number()};
    if (model.fabric.density <= 0 || model.fabric.absorption < 0 || model.fabric.wetGain < 0) return false;
    model.rest.resize(points);
    model.area.resize(points);
    for (auto& point : model.rest) point = read.vector();
    for (auto& area : model.area) { area = read.number(); if (area <= 0) return false; }
    model.triangles.resize(cloth);
    model.body.resize(body);
    for (auto& triangle : model.triangles) triangle = read.triangle(points);
    for (auto& triangle : model.body) triangle = read.triangle(model.bodyVertices);
    model.links.resize(links);
    for (auto& link : model.links)
    {
        link = {read.integer(), read.integer(), read.number(), read.number()};
        if (link.a >= points || link.b >= points || link.a == link.b || link.length <= 0 || link.compliance < 0) return false;
    }
    model.anchors.resize(anchors);
    std::vector<bool> pinned(points);
    for (auto& anchor : model.anchors)
    {
        anchor = {read.integer(), read.triangle(model.bodyVertices), read.vector(), read.vector()};
        if (anchor.point >= points || pinned[anchor.point]) return false;
        pinned[anchor.point] = true;
    }
    model.tree.resize(nodes);
    std::vector<bool> seen(body);
    std::vector<std::uint32_t> parents(nodes);
    for (std::uint32_t i = 0; i < nodes; ++i)
    {
        auto& branch = model.tree[i];
        const auto faces = read.integer();
        if (faces > 8) return false;
        if (faces == 0)
        {
            branch.left = read.integer();
            branch.right = read.integer();
            if (branch.left <= i || branch.left >= nodes || branch.right <= i || branch.right >= nodes ||
                ++parents[branch.left] != 1 || ++parents[branch.right] != 1) return false;
        }
        else
        {
            branch.faces.resize(faces);
            for (auto& face : branch.faces)
            {
                face = read.integer();
                if (face >= body || seen[face]) return false;
                seen[face] = true;
            }
        }
    }
    if (signature == 0x32464247)
    {
        model.mount = {read.number(), read.number(), read.vector(), read.vector(), read.vector(), true};
        const auto& mount = model.mount;
        if (mount.scale < .15 - 1e-7 || mount.scale > 1 || mount.centreHeight <= 0 || mount.centreHeight > 3 ||
            mount.deckLow.x >= mount.deckHigh.x || mount.deckLow.y >= mount.deckHigh.y || mount.deckLow.z >= mount.deckHigh.z) return false;
    }
    if (!read.complete() || std::find(seen.begin(), seen.end(), false) != seen.end() ||
        std::find(parents.begin() + 1, parents.end(), 0u) != parents.end()) return false;
    Reader motion(samples);
    model.motion.resize(std::size_t(model.frames) * model.bodyVertices);
    for (auto& point : model.motion) point = motion.vector();
    return motion.complete();
}

inline void normals(const std::vector<Vector>& points, const std::vector<Triangle>& faces, std::vector<Vector>& result)
{
    result.assign(points.size(), {});
    for (const auto& triangle : faces)
    {
        const auto [a, b, c] = triangle.vertices;
        const Vector direction = (points[b] - points[a]).cross(points[c] - points[a]);
        result[a] += direction;
        result[b] += direction;
        result[c] += direction;
    }
}

struct Bounds
{
    Vector low, high;
    void expand(Vector p)
    {
        low = {std::min(low.x, p.x), std::min(low.y, p.y), std::min(low.z, p.z)};
        high = {std::max(high.x, p.x), std::max(high.y, p.y), std::max(high.z, p.z)};
    }
    double distance(Vector p) const
    {
        return (p - Vector{std::clamp(p.x, low.x, high.x), std::clamp(p.y, low.y, high.y), std::clamp(p.z, low.z, high.z)}).squared();
    }
};

class Solver
{
public:
    static constexpr double Step = 1.0 / 120.0;
    Model data;
    std::vector<Vector> points, body;
    bool bodyMoving = true;
    double wetness = 0;
    int contacts = 0;

    bool setup(Model source)
    {
        if (source.rest.empty() || source.motion.empty()) return false;
        data = std::move(source);
        const auto count = data.rest.size();
        previous.resize(count);
        velocity.resize(count);
        force.resize(count);
        direction.resize(count);
        mass.assign(count, 0);
        lambda.resize(data.links.size());
        contact.resize(count);
        body.resize(data.bodyVertices);
        bounds.resize(data.tree.size());
        duration = (data.frames - 1) / 30.0;
        std::vector<bool> pinned(count);
        for (const auto& anchor : data.anchors) pinned[anchor.point] = true;
        movable.clear();
        for (std::size_t i = 0; i < count; ++i) if (!pinned[i]) movable.push_back(i);
        reset();
        return true;
    }

    void reset(double rain = 0)
    {
        accumulator = clock = 0;
        lastTime = -1;
        wetness = std::clamp(rain / 62, 0., 1.);
        contacts = 0;
        points = data.rest;
        std::fill(velocity.begin(), velocity.end(), Vector{});
        pose(0);
        for (auto i : movable) project(points[i]);
    }

    bool advance(double dt, Vector wind, Vector gravity, double rain)
    {
        accumulator += std::clamp(dt, 0., .075);
        bool stepped = false;
        while (accumulator + 1e-9 >= Step)
        {
            accumulator -= Step;
            substep(wind, gravity, rain);
            stepped = true;
        }
        return stepped;
    }

private:
    std::vector<Vector> previous, velocity, force, direction;
    std::vector<double> mass, lambda;
    std::vector<std::size_t> movable;
    std::vector<bool> contact;
    std::vector<Bounds> bounds;
    double accumulator = 0, clock = 0, lastTime = -1, duration = 0;

    void pose(double dt)
    {
        if (bodyMoving) clock = std::fmod(clock + dt, duration * 2);
        const double time = std::min(clock, duration * 2 - clock);
        if (time == lastTime) return;
        lastTime = time;
        const double frame = time * 30;
        const auto from = std::min(static_cast<std::uint32_t>(frame), data.frames - 2);
        const double blend = frame - from;
        for (std::size_t i = 0; i < body.size(); ++i)
        {
            const Vector a = data.motion[from * body.size() + i], b = data.motion[(from + 1) * body.size() + i];
            body[i] = a + (b - a) * blend;
        }
        for (std::size_t i = data.tree.size(); i-- > 0;)
        {
            const auto& branch = data.tree[i];
            if (!branch.faces.empty())
            {
                const Vector p = body[data.body[branch.faces[0]].vertices[0]];
                bounds[i] = {p, p};
                for (auto face : branch.faces) for (auto vertex : data.body[face].vertices) bounds[i].expand(body[vertex]);
            }
            else
            {
                bounds[i] = bounds[branch.left];
                bounds[i].expand(bounds[branch.right].low);
                bounds[i].expand(bounds[branch.right].high);
            }
        }
        for (const auto& anchor : data.anchors)
        {
            const auto [i, j, k] = anchor.face.vertices;
            const Vector a = body[i], b = body[j], c = body[k];
            const Vector tangent = (b - a).unit(), normal = tangent.cross(c - a).unit();
            points[anchor.point] = a * anchor.weight.x + b * anchor.weight.y + c * anchor.weight.z
                + tangent * anchor.offset.x + normal.cross(tangent) * anchor.offset.y + normal * anchor.offset.z;
        }
    }

    struct Nearest { Vector point, normal; double distance; };

    static Vector segment(Vector p, Vector a, Vector b)
    {
        const Vector edge = b - a;
        return a + edge * std::clamp((p - a).dot(edge) / std::max(edge.squared(), 1e-20), 0., 1.);
    }

    void search(std::uint32_t node, Vector p, double distance, Nearest& best) const
    {
        if (distance >= best.distance) return;
        const auto& branch = data.tree[node];
        if (branch.faces.empty())
        {
            const auto a = branch.left, b = branch.right;
            const auto da = bounds[a].distance(p), db = bounds[b].distance(p);
            if (da <= db) { search(a, p, da, best); search(b, p, db, best); }
            else { search(b, p, db, best); search(a, p, da, best); }
            return;
        }
        for (auto face : branch.faces)
        {
            const auto [i, j, k] = data.body[face].vertices;
            const Vector a = body[i], b = body[j], c = body[k];
            const Vector ab = b - a, ac = c - a, area = ab.cross(ac), normal = area.unit();
            if (normal.squared() < .5) continue;
            Vector nearest = p - normal * (p - a).dot(normal);
            const Vector from = nearest - a;
            const double u = from.cross(ac).dot(normal), v = ab.cross(from).dot(normal);
            if (u < 0 || v < 0 || u + v > area.dot(normal))
            {
                nearest = segment(p, a, b);
                for (const Vector edge : { segment(p, b, c), segment(p, c, a) })
                    if ((edge - p).squared() < (nearest - p).squared()) nearest = edge;
            }
            const double d = (nearest - p).squared();
            if (d < best.distance) best = {nearest, normal, d};
        }
    }

    bool project(Vector& point) const
    {
        const double scale = data.mount.scale, thickness = .004 / scale;
        Nearest nearest{{}, {}, (.15 / scale) * (.15 / scale)};
        search(0, point, bounds[0].distance(point), nearest);
        const double depth = thickness - (point - nearest.point).dot(nearest.normal);
        const bool contactBody = nearest.normal.squared() >= .5 && depth > 0;
        if (contactBody) point += nearest.normal * depth;
        if (!data.mount.enabled) return contactBody;
        const auto& deck = data.mount;
        const Vector low = point - deck.deckLow, high = deck.deckHigh - point;
        const Vector margin{std::min(low.x, high.x), std::min(low.y, high.y), std::min(low.z, high.z)};
        if (margin.x < 0 || margin.y < 0 || margin.z < 0) return contactBody;
        if (margin.y <= margin.x && margin.y <= margin.z) point.y = low.y < high.y ? deck.deckLow.y - thickness : deck.deckHigh.y + thickness;
        else if (margin.x <= margin.z) point.x = low.x < high.x ? deck.deckLow.x - thickness : deck.deckHigh.x + thickness;
        else point.z = low.z < high.z ? deck.deckLow.z - thickness : deck.deckHigh.z + thickness;
        return true;
    }

    void substep(Vector wind, Vector gravity, double rain)
    {
        const double target = std::clamp(rain / 62, 0., 1.);
        wetness += (target - wetness) * (1 - std::exp(-(target > wetness ? data.fabric.absorption : .12) * Step));
        const double density = data.fabric.density * (1 + wetness * data.fabric.wetGain);
        const double loss = std::exp(-(1.9 + wetness * .75) * Step);
        const double scale = data.mount.scale;
        pose(Step);
        normals(points, data.triangles, direction);
        for (auto i : movable)
        {
            const Vector face = direction[i].unit(), flow = (wind - velocity[i] * scale).limit(31);
            const double incidence = face.dot(flow);
            force[i] = (face * (.44 * incidence * std::abs(incidence) / density) + flow * (.077 * flow.length() / density)).limit(36);
            mass[i] = 1 / (data.area[i] * scale * scale * density);
            previous[i] = points[i];
        }
        for (auto i : movable)
        {
            velocity[i] = velocity[i] * loss + (force[i] + gravity) * (Step / scale);
            points[i] += velocity[i] * Step;
        }
        std::fill(lambda.begin(), lambda.end(), 0);
        std::fill(contact.begin(), contact.end(), false);
        for (int pass = 0; pass < 6; ++pass)
        {
            for (std::size_t i = 0; i < data.links.size(); ++i)
            {
                const auto& link = data.links[i];
                const auto a = link.a, b = link.b;
                const Vector edge = points[a] - points[b];
                const double distance = edge.length(), weight = mass[a] + mass[b];
                if (distance < 1e-7 || weight <= 0) continue;
                const double alpha = link.compliance / (Step * Step);
                const double correction = (link.length - distance - alpha * lambda[i]) / (weight + alpha);
                lambda[i] += correction;
                points[a] += edge * (mass[a] * correction / distance);
                points[b] += edge * (-mass[b] * correction / distance);
            }
            if (pass == 0 || pass == 5)
                for (auto i : movable) if (project(points[i])) contact[i] = true;
        }
        contacts = 0;
        for (auto i : movable)
        {
            if (contact[i]) ++contacts;
            velocity[i] = ((points[i] - previous[i]) * ((contact[i] ? .76 : 1) / Step)).limit(12 / scale);
        }
    }
};
}
