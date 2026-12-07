using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;

foreach (var name in new[] { "Water", "Foliage", "Storm" })
{
    string source = File.ReadAllText(Path.Combine(args[0], name + ".shader"));
    Match program = Regex.Match(source, @"CGPROGRAM([\s\S]+?)ENDCG");
    if (!program.Success) throw new InvalidOperationException("Missing shader program.");
    string code = Regex.Replace(program.Groups[1].Value, @"(?m)^\s*#pragma [^\r\n]+", "");
    string prefix = "#define SHADER_API_D3D11 1\n#define SHADER_API_DESKTOP 1\n#define UNITY_VERSION 6000612\n"
        + "#define SHADER_TARGET 35\n#define UNITY_PASS_FORWARDBASE 1\n#define FOG_LINEAR 1\n";
    foreach (bool instanced in name == "Foliage" ? new[] { false, true } : new[] { false })
    {
        string path = Path.Combine(args[1], name + (instanced ? "-instanced" : "") + ".hlsl");
        File.WriteAllText(path, prefix + (instanced ? "#define INSTANCING_ON 1\n" : "")
            + "#include \"HLSLSupport.cginc\"\n#include \"UnityShaderVariables.cginc\"\n" + code);
        foreach ((string entry, string profile) in new[] { (name == "Storm" ? "vert_img" : "vertex", "vs_5_0"), ("fragment", "ps_5_0") })
        {
            int status = Native.D3DCompileFromFile(path, IntPtr.Zero, new IntPtr(1), entry, profile,
                Native.EnableBackwardsCompatibility, 0, out var binary, out var messages);
            string diagnostic = "";
            if (messages != IntPtr.Zero)
            {
                var vtable = Marshal.ReadIntPtr(messages);
                var getPointer = Marshal.GetDelegateForFunctionPointer<Native.BufferPointer>(Marshal.ReadIntPtr(vtable, 3 * IntPtr.Size));
                diagnostic = Marshal.PtrToStringAnsi(getPointer(messages)) ?? "";
                Marshal.Release(messages);
            }
            if (binary != IntPtr.Zero) Marshal.Release(binary);
            if (status < 0) throw new InvalidOperationException($"{path} {profile}: {diagnostic}");
            Console.WriteLine($"{name}{(instanced ? " instanced" : "")} {profile} compiled");
        }
    }
}

static class Native
{
    public const uint EnableBackwardsCompatibility = 1 << 12;

    [UnmanagedFunctionPointer(CallingConvention.StdCall)]
    public delegate IntPtr BufferPointer(IntPtr blob);

    [DllImport("d3dcompiler_47.dll", ExactSpelling = true, CharSet = CharSet.Unicode)]
    public static extern int D3DCompileFromFile(string name, IntPtr defines, IntPtr include,
        [MarshalAs(UnmanagedType.LPStr)] string entry, [MarshalAs(UnmanagedType.LPStr)] string profile,
        uint flags, uint flags2, out IntPtr bytes, out IntPtr diagnostics);
}
