Shader "GameBrain/Environment Water" {
    Properties {
        _CoastalPhase ("Seabed phase", 2D) = "black" {}
        _CoastalGain ("Seabed gain", 2D) = "white" {}
        _RegionalDepth ("Connected water depth", 2D) = "black" {}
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

            sampler2D _CoastalPhase, _CoastalGain, _RegionalDepth;
            float4 _Region, _Grid, _WaterFocus, _Hull;
            float _Coastal, _CoastalSpan, _CoastalWidth;
            float4 _BandA, _BandB, _BandC, _WavePhase, _Share, _WaveState, _Drift;

            struct WaterPoint {
                float4 clip : SV_POSITION;
                float3 world : TEXCOORD0;
                float3 field : TEXCOORD1;
                UNITY_FOG_COORDS(2)
            };

            float4 seabed(sampler2D source, float2 uv, float2 size) {
                float2 grid = saturate(uv) * (size - 1);
                float2 low = floor(grid);
                float2 high = min(low + 1, size - 1);
                float2 ratio = grid - low;
                float4 a = tex2Dlod(source, float4((low + .5) / size, 0, 0));
                float4 b = tex2Dlod(source, float4((float2(high.x, low.y) + .5) / size, 0, 0));
                float4 c = tex2Dlod(source, float4((float2(low.x, high.y) + .5) / size, 0, 0));
                float4 d = tex2Dlod(source, float4((high + .5) / size, 0, 0));
                return lerp(lerp(a, b, ratio.x), lerp(c, d, ratio.x), ratio.y);
            }

            float depthAt(float2 site) {
                return seabed(_RegionalDepth, (site - _Region.xy) / _Region.zw, _Grid.xy).r;
            }

            float2 regionalPoint(float2 grid) {
                float2 centre = clamp(_WaterFocus.xy, _Region.xy, _Region.xy + _Region.zw);
                float2 extent = abs(_Region.xy + step(0, grid) * _Region.zw - centre);
                float2 dense = min(extent, 55);
                float2 t = max(abs(grid) - .58, 0) / .42;
                return centre + grid * dense + sign(grid) * (extent - dense) * t * t * t * t;
            }

            float wave(float4 band, float phase, float amplitude, float2 position) {
                return amplitude * sin(band.z * dot(band.xy, position - _Drift.xy) - _WaveState.x * band.w + phase);
            }

            float3 surface(float2 site, float3 amplitudes, float3 phase, float depth) {
                float total = dot(amplitudes, float3(1, 1, 1));
                float limit = total > 0 ? saturate(depth * .39 / total) : 1;
                float offset = limit * (wave(_BandA, phase.x, amplitudes.x, site) +
                    wave(_BandB, phase.y, amplitudes.y, site) + wave(_BandC, phase.z, amplitudes.z, site));
                return float3(offset, depth, (1 - limit) * smoothstep(0, .4, depth));
            }

            WaterPoint vertex(appdata_base v) {
                WaterPoint o;
                float3 world = mul(unity_ObjectToWorld, v.vertex).xyz;
                bool regional = _Grid.x > 1;
                if (regional) world.xz = regionalPoint(v.vertex.xz);
                float2 site = world.xz;
                float3 amplitudes = (_WaveState.y * _Share.xyz + float3(0, 0, _WaveState.z)) * 0.5;
                float depth = regional ? depthAt(site) : 1e6;
                float3 field = surface(site, amplitudes, _WavePhase.xyz, depth);
                if (_Coastal > 0.5) {
                    float blend = regional ? smoothstep(.4, .5, max(abs(site.x), abs(site.y)) / _CoastalSpan) : 0;
                    if (blend < 1) {
                        float2 uv = site / _CoastalSpan + .5;
                        float4 bed = seabed(_CoastalPhase, uv, _CoastalWidth.xx);
                        float3 gain = seabed(_CoastalGain, uv, _CoastalWidth.xx).rgb;
                        field = lerp(surface(site, amplitudes * gain, _WavePhase.xyz + bed.yzw, min(depth, bed.r)), field, blend);
                    }
                }
                if (regional) field.x *= 1 - smoothstep(32, 90, distance(site, _WaterFocus.xy));
                world.y += field.x;
                o.clip = mul(UNITY_MATRIX_VP, float4(world, 1));
                o.world = world;
                o.field = float3(field.x / max(_WaveState.y * 0.5, 0.01), field.yz);
                UNITY_TRANSFER_FOG(o, o.clip);
                return o;
            }

            fixed4 fragment(WaterPoint i) : SV_Target {
                bool regional = _Grid.x > 1;
                float depth = regional ? depthAt(i.world.xz) : i.field.y;
                if (regional || _Coastal > .5) clip(depth - .00001);
                float3 normal = normalize(cross(ddx(i.world), ddy(i.world)));
                if (normal.y < 0) normal = -normal;
                float3 water = lerp(float3(.025,.23,.29), float3(.025,.12,.16), saturate(_WaveState.w / 85.0));
                float foam = smoothstep(.72, 1, i.field.x) * min(_WaveState.y * .45, .75)
                    + i.field.z * smoothstep(-.16, .14, i.field.x) * .8;
                if (regional || dot(_Hull.zw, _Hull.zw) > .1156) {
                    float2 p = i.world.xz - _Drift.xy;
                    float streak = sin(dot(p, float2(1.42, 2.37)) + sin(p.x * 1.2) - _WaveState.x * 1.6);
                    if (regional) {
                        water = lerp(float3(.025,.34,.32), water * .58, smoothstep(0, 3.5, depth)) * (1 + .09 * streak);
                        foam += .58 * (1 - smoothstep(0, .28 + .1 * streak, depth));
                    }
                    float speed = length(_Hull.zw);
                    if (speed > .34) {
                        float2 heading = _Hull.zw / speed;
                        float2 delta = i.world.xz - _Hull.xy;
                        float aft = -dot(delta, heading);
                        float across = abs(dot(delta, float2(-heading.y, heading.x)));
                        float trail = abs(across - .54 - aft * .33 + .09 * streak);
                        foam += smoothstep(.34, 2.6, speed) * smoothstep(-.7, .4, aft)
                            * (1 - smoothstep(0, min(24, speed * 3.7), aft))
                            * (1 - smoothstep(0, .37 + max(0, aft) * .06, trail));
                    }
                }
                float light = .66 + .34 * saturate(dot(normal, normalize(float3(-.3, 1, .38))));
                fixed4 color = fixed4(lerp(water * light, float3(.57,.82,.82), saturate(foam)), 1);
                UNITY_APPLY_FOG(i.fogCoord, color);
                return color;
            }
            ENDCG
        }
    }
}
