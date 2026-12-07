Shader "GameBrain/Environment Storm" {
    Properties { _MainTex ("Scene", 2D) = "black" {} }
    SubShader {
        Cull Off ZWrite Off ZTest Always
        Pass {
            CGPROGRAM
            #pragma target 3.5
            #pragma vertex vert_img
            #pragma fragment fragment
            #include "UnityCG.cginc"

            sampler2D _MainTex;
            UNITY_DECLARE_DEPTH_TEXTURE(_CameraDepthTexture);
            float4 _MainTex_TexelSize, _CloudLayer, _CloudAdvection, _CloudBolt, _CloudHorizon, _ViewFrustum;
            float3 _EyePosition, _EyeForward, _EyeRight, _EyeUp;

            float cloud_hash(float3 position) {
                position = frac(position * .1031);
                position += dot(position, position.yzx + 33.33);
                return frac((position.x + position.y) * position.z);
            }

            float noise_3d(float3 position) {
                float3 cell = floor(position);
                float3 w = smoothstep(0, 1, frac(position));
                float back = lerp(lerp(cloud_hash(cell), cloud_hash(cell + float3(1,0,0)), w.x),
                    lerp(cloud_hash(cell + float3(0,1,0)), cloud_hash(cell + float3(1,1,0)), w.x), w.y);
                float front = lerp(lerp(cloud_hash(cell + float3(0,0,1)), cloud_hash(cell + float3(1,0,1)), w.x),
                    lerp(cloud_hash(cell + float3(0,1,1)), cloud_hash(cell + float3(1,1,1)), w.x), w.y);
                return lerp(back, front, w.z);
            }

            float4 volume(float3 eye, float3 ray, float distance) {
                float altitude = _CloudLayer.x, thickness = _CloudLayer.y, coverage = _CloudLayer.z;
                float vertical = abs(ray.y) < .001 ? (ray.y < 0 ? -.001 : .001) : ray.y;
                float2 limits = (float2(altitude, altitude + thickness) - eye.y) / vertical;
                float entry = max(0, min(limits.x, limits.y));
                float exit = min(distance, max(limits.x, limits.y));
                if (exit <= entry || coverage <= 0) return 0;
                float march = (exit - entry) / 18;
                float through = 1;
                float3 color = 0;
                [loop] for (int count = 0; count < 18; count++) {
                    float3 site = eye + ray * (entry + (count + .5) * march);
                    float height = (site.y - altitude) / thickness;
                    float2 p = (float2(site.x, -site.z) + float2(_CloudAdvection.x, -_CloudAdvection.y)) / 580;
                    float3 cell = float3(p.x + _CloudLayer.w, height * 1.4, p.y - _CloudLayer.w);
                    float density = max(0, .74 * noise_3d(cell) + .26 * noise_3d(cell * 3.13) - lerp(.84, .31, coverage));
                    density *= smoothstep(0, .2, height) * (1 - smoothstep(.74, 1, height));
                    float opacity = 1 - exp(-density * march * .024);
                    float3 shade = lerp(float3(.125,.17,.23), float3(.76,.81,.82), height * (1 - .43 * coverage));
                    float3 separation = site - _CloudBolt.xyz;
                    shade += float3(.72,.79,1) * _CloudBolt.w * 1.9 * exp(-dot(separation, separation) / 240000);
                    color += through * opacity * shade;
                    through *= 1 - opacity;
                    if (through < .025) break;
                }
                return float4(color, 1 - through);
            }

            fixed4 fragment(v2f_img i) : SV_Target {
                float2 depthUv = i.uv;
                #if UNITY_UV_STARTS_AT_TOP
                if (_MainTex_TexelSize.y < 0) depthUv.y = 1 - depthUv.y;
                #endif
                float eyeZ = LinearEyeDepth(SAMPLE_DEPTH_TEXTURE(_CameraDepthTexture, depthUv));
                float2 screen = i.uv * 2 - 1;
                float3 ray = normalize(_EyeForward + _EyeRight * (screen.x * _ViewFrustum.x) + _EyeUp * (screen.y * _ViewFrustum.y));
                bool sky = eyeZ >= _ViewFrustum.z * .9999;
                float distance = sky ? _ViewFrustum.z : min(_ViewFrustum.z, eyeZ / max(dot(ray, _EyeForward), .001));
                float4 cloud = volume(_EyePosition, ray, distance);
                float3 background = tex2D(_MainTex, i.uv).rgb;
                if (sky) {
                    float3 zenith = lerp(float3(.27,.48,.68), float3(.14,.20,.29), _CloudLayer.z);
                    background = lerp(_CloudHorizon.rgb, zenith, smoothstep(0, .75, ray.y));
                    background += _CloudBolt.w * float3(.13,.16,.23);
                }
                return fixed4(cloud.rgb + (1 - cloud.a) * background, 1);
            }
            ENDCG
        }
    }
}
