Shader "GameBrain/Environment Water" {
    Properties {
        _CoastalPhase ("Seabed phase", 2D) = "black" {}
        _CoastalGain ("Seabed gain", 2D) = "white" {}
    }
    SubShader {
        Tags { "RenderType"="Opaque" }
        Cull Off
        Pass {
            CGPROGRAM
            #pragma target 3.5
            #pragma vertex vertex
            #pragma fragment fragment
            #pragma multi_compile_fog
            #include "UnityCG.cginc"

            sampler2D _CoastalPhase, _CoastalGain;
            float _Coastal, _CoastalSpan, _CoastalWidth;
            float4 _BandA, _BandB, _BandC, _WavePhase, _Share, _WaveState, _Drift;

            struct WaterPoint {
                float4 clip : SV_POSITION;
                float3 world : TEXCOORD0;
                float3 field : TEXCOORD1;
                UNITY_FOG_COORDS(2)
            };

            float4 seabed(sampler2D source, float2 position) {
                float2 grid = saturate(position / _CoastalSpan + 0.5) * (_CoastalWidth - 1);
                float2 low = floor(grid);
                float2 high = min(low + 1, _CoastalWidth - 1);
                float2 ratio = grid - low;
                float4 a = tex2Dlod(source, float4((low + .5) / _CoastalWidth, 0, 0));
                float4 b = tex2Dlod(source, float4((float2(high.x, low.y) + .5) / _CoastalWidth, 0, 0));
                float4 c = tex2Dlod(source, float4((float2(low.x, high.y) + .5) / _CoastalWidth, 0, 0));
                float4 d = tex2Dlod(source, float4((high + .5) / _CoastalWidth, 0, 0));
                return lerp(lerp(a, b, ratio.x), lerp(c, d, ratio.x), ratio.y);
            }

            float wave(float4 band, float phase, float amplitude, float2 position) {
                return amplitude * sin(band.z * dot(band.xy, position - _Drift.xy) - _WaveState.x * band.w + phase);
            }

            WaterPoint vertex(appdata_base v) {
                WaterPoint o;
                float3 world = mul(unity_ObjectToWorld, v.vertex).xyz;
                float2 site = world.xz;
                float3 amplitudes = (_WaveState.y * _Share.xyz + float3(0, 0, _WaveState.z)) * 0.5;
                float3 phase = _WavePhase.xyz;
                float depth = 1;
                float limit = 1;
                if (_Coastal > 0.5) {
                    float4 bed = seabed(_CoastalPhase, site);
                    depth = bed.x;
                    phase += bed.yzw;
                    amplitudes *= seabed(_CoastalGain, site).rgb;
                    float total = dot(amplitudes, float3(1, 1, 1));
                    if (total > 0) limit = min(1, max(0, depth) * 0.39 / total);
                }
                float offset = limit * (wave(_BandA, phase.x, amplitudes.x, site) +
                    wave(_BandB, phase.y, amplitudes.y, site) + wave(_BandC, phase.z, amplitudes.z, site));
                world.y += offset;
                o.clip = mul(UNITY_MATRIX_VP, float4(world, 1));
                o.world = world;
                o.field = float3(offset / max(_WaveState.y * 0.5, 0.01), depth, (1 - limit) * smoothstep(0, .4, depth));
                UNITY_TRANSFER_FOG(o, o.clip);
                return o;
            }

            fixed4 fragment(WaterPoint i) : SV_Target {
                if (_Coastal > .5) clip(i.field.y - .00001);
                float3 normal = normalize(cross(ddx(i.world), ddy(i.world)));
                if (normal.y < 0) normal = -normal;
                float3 water = lerp(float3(.025,.23,.29), float3(.025,.12,.16), saturate(_WaveState.w / 85.0));
                float foam = smoothstep(.72, 1, i.field.x) * min(_WaveState.y * .45, .75)
                    + i.field.z * smoothstep(-.16, .14, i.field.x) * .8;
                float light = .66 + .34 * saturate(dot(normal, normalize(float3(-.3, 1, .38))));
                fixed4 color = fixed4(lerp(water * light, float3(.57,.82,.82), saturate(foam)), 1);
                UNITY_APPLY_FOG(i.fogCoord, color);
                return color;
            }
            ENDCG
        }
    }
}
