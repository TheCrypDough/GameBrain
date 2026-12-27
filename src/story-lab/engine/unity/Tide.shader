Shader "GameBrain/Tide"
{
    Properties { _Color ("Deep water", Color) = (0.055,0.24,0.32,1) }
    SubShader
    {
        Tags { "RenderType" = "Opaque" }
        Pass
        {
            CGPROGRAM
            #pragma vertex vert
            #pragma fragment frag
            #include "UnityCG.cginc"
            float4 _Color;
            float _StoryTime;
            struct Tide { float4 clip : SV_POSITION; float3 world : TEXCOORD0; };
            Tide vert(float4 vertex : POSITION)
            {
                Tide output;
                output.clip = UnityObjectToClipPos(vertex);
                output.world = mul(unity_ObjectToWorld, vertex).xyz;
                return output;
            }
            float4 frag(Tide input) : SV_Target
            {
                float2 p = input.world.xz;
                float3 eye = normalize(_WorldSpaceCameraPos.xyz - input.world);
                float swell = sin(dot(p,float2(.12,.52)) + _StoryTime * 1.8);
                float riffle = sin(dot(p,float2(1.51,-1.22)) + 2.4 * _StoryTime + swell);
                float3 normal = normalize(float3(.09 * riffle,1,.09 * swell + .05 * riffle));
                float sheen = pow(1 - saturate(dot(eye, normal)),4);
                float shine = pow(saturate(dot(reflect(-eye,normal),normalize(float3(.42,.16,1)))),160);
                float3 sea = lerp(_Color.rgb, float3(.57,.64,.67), sheen * .76);
                return float4(sea + float3(1,.75,.44) * shine,1);
            }
            ENDCG
        }
    }
}
