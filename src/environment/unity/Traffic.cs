using System;
using UnityEngine;

namespace GameBrain.EnvironmentKit
{
    public sealed partial class GameBrainEnvironment
    {
        public GameObject fleetAsset;
        private Transform[] vehicles;

        private void BuildTraffic()
        {
            if (layout.traffic == null || layout.traffic.count == 0) return;
            if (!fleetAsset) throw new InvalidOperationException("The traffic fleet is missing.");
            var bodies = fleetAsset.GetComponentsInChildren<MeshFilter>(true);
            var names = new[] { "Taxi", "Van", "Coupe" };
            vehicles = new Transform[layout.traffic.count];
            for (int i = 0; i < vehicles.Length; i++)
            {
                string label = names[i % names.Length];
                var part = Array.Find(bodies, f => f.name == label || f.sharedMesh.name == label);
                if (!part) throw new InvalidOperationException("Missing traffic mesh " + label);
                var vehicle = new GameObject(label);
                vehicle.transform.SetParent(transform, false);
                vehicle.AddComponent<MeshFilter>().sharedMesh = part.sharedMesh;
                vehicle.AddComponent<MeshRenderer>().sharedMaterials = part.GetComponent<MeshRenderer>().sharedMaterials;
                vehicle.transform.localScale = Vector3.one * layout.traffic.scale;
                vehicles[i] = vehicle.transform;
            }
        }

        private bool RoadVisible(Vector3 at)
        {
            for (int i = 0; i < tiles.Length; i++)
            {
                var tile = layout.tiles[i];
                if (tile.visualOnly && tiles[i].gameObject.activeSelf && at.x >= tile.west && at.x <= tile.east
                    && at.z >= tile.south && at.z <= tile.north) return true;
            }
            return false;
        }

        private void UpdateTraffic()
        {
            if (vehicles == null) return;
            double clock = TrafficPlan.Clock(profile.keyframes, state.Time);
            int index = 0;
            foreach (var route in layout.traffic.routes)
            {
                Vector3 Position(double t)
                {
                    var p = route.Sample(t);
                    return new Vector3((float)p.East, (float)p.Up, -(float)p.South);
                }
                double period = route.points[route.points.Length - 4];
                int count = layout.traffic.perRoute;
                for (int i = 0; i < count; i++)
                {
                    var car = vehicles[index++];
                    double t = clock + (route.phase + (double)i / count) * period;
                    Vector3 point = Position(t);
                    bool visible = RoadVisible(point);
                    if (car.gameObject.activeSelf != visible) car.gameObject.SetActive(visible);
                    if (visible) car.SetPositionAndRotation(point, Quaternion.LookRotation(Position(t+.1) - Position(t-.1)));
                }
            }
        }
    }
}
