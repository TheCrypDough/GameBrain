using UnityEngine;

namespace GameBrain.EnvironmentKit
{
    public sealed class EnvironmentStormCamera : MonoBehaviour
    {
        private Camera view;
        private Material material;
        public Vector3 Bolt;

        public void Configure(Camera camera, Shader shader)
        {
            view = camera;
            view.depthTextureMode |= DepthTextureMode.Depth;
            if (shader != null && shader.isSupported) material = new Material(shader);
        }

        public void SetWeather(EnvironmentProfile profile, float east, float north, WeatherState weather, Color sky, float flash)
        {
            if (material == null) return;
            material.SetVector("_CloudLayer", new Vector4((float)(profile.waterLevel + profile.storm.@base),
                (float)profile.storm.depth, (float)EnvironmentModel.Cover(profile.storm, weather),
                profile.seed % 997 / 997f * 17));
            material.SetVector("_CloudAdvection", new Vector4(east, north, 0, 0));
            material.SetVector("_CloudBolt", new Vector4(Bolt.x, Bolt.y, Bolt.z, flash));
            material.SetColor("_CloudHorizon", sky);
        }

        private void OnRenderImage(RenderTexture source, RenderTexture destination)
        {
            if (material == null)
            {
                Graphics.Blit(source, destination);
                return;
            }
            var eye = view.transform;
            material.SetVector("_EyePosition", eye.position);
            material.SetVector("_EyeForward", eye.forward);
            material.SetVector("_EyeRight", eye.right);
            material.SetVector("_EyeUp", eye.up);
            float height = Mathf.Tan(view.fieldOfView * .5f * Mathf.Deg2Rad);
            material.SetVector("_ViewFrustum", new Vector4(height * view.aspect, height, view.farClipPlane, 0));
            Graphics.Blit(source, destination, material);
        }

        private void OnDestroy()
        {
            if (material != null) Destroy(material);
        }
    }
}
