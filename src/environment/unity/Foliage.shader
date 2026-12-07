Shader "GameBrain/Environment Foliage" {
    Properties { _Tint ("Species tint", Color) = (0.24,0.40,0.21,1) }
    SubShader {
        Tags { "RenderType"="Opaque" }
        Pass {
            CGPROGRAM
            #pragma target 3.5
            #pragma vertex vertex
            #pragma fragment fragment
            #pragma multi_compile_instancing
            #pragma multi_compile_fog
            #include "UnityCG.cginc"

            float4 _Tint, _GBGroveWind, _GBGrovePhase;
            struct Stem {
                float4 clip : SV_POSITION;
                float light : TEXCOORD0;
                UNITY_FOG_COORDS(1)
            };

            Stem vertex(appdata_base v) {
                UNITY_SETUP_INSTANCE_ID(v);
                Stem o;
                float3 root = mul(unity_ObjectToWorld, float4(0,0,0,1)).xyz;
                float3 world = mul(unity_ObjectToWorld, v.vertex).xyz;
                float height = length(mul((float3x3)unity_ObjectToWorld, float3(0,1,0)));
                float2 site = root.xz + _GBGroveWind.xy * .4;
                float front = _GBGrovePhase.x + 6.2831853 * dot(site, float2(.85,.53)) / 43;
                float eddy = _GBGrovePhase.y + 6.2831853 * dot(site, float2(-.39,.92)) / 16;
                float surge = .5 + .35 * sin(front) + .15 * sin(eddy);
                float scale = _GBGroveWind.z / max(length(_GBGroveWind.xy), 1.5);
                float2 wind = _GBGroveWind.xy * (1 + surge * scale)
                    + float2(-_GBGroveWind.y,_GBGroveWind.x) * (.24 * scale * surge * sin(eddy));
                float speed = length(wind);
                float fraction = saturate(v.vertex.y);
                world.xz += wind / max(speed, .001) * (.215 * height * fraction * fraction * tanh(speed * speed / 290));
                o.clip = mul(UNITY_MATRIX_VP, float4(world, 1));
                o.light = .64 + .36 * saturate(dot(UnityObjectToWorldNormal(v.normal), normalize(float3(-.6, 1, .4))));
                UNITY_TRANSFER_FOG(o, o.clip);
                return o;
            }

            fixed4 fragment(Stem i) : SV_Target {
                fixed4 color = fixed4(_Tint.rgb * i.light, 1);
                UNITY_APPLY_FOG(i.fogCoord, color);
                return color;
            }
            ENDCG
        }
    }
}
