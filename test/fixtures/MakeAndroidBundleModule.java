import com.android.aapt.Resources.Item;
import com.android.aapt.Resources.Primitive;
import com.android.aapt.Resources.XmlAttribute;
import com.android.aapt.Resources.XmlElement;
import com.android.aapt.Resources.XmlNamespace;
import com.android.aapt.Resources.XmlNode;
import java.nio.file.Files;
import java.nio.file.Path;

class MakeAndroidBundleModule {
    private static final String ANDROID = "http://schemas.android.com/apk/res/android";

    static XmlAttribute number(String name, int id, int value) {
        return XmlAttribute.newBuilder().setNamespaceUri(ANDROID).setName(name).setResourceId(id).setValue(Integer.toString(value))
            .setCompiledItem(Item.newBuilder().setPrim(Primitive.newBuilder().setIntDecimalValue(value))).build();
    }

    static XmlAttribute flag(String name, int id, boolean value) {
        return XmlAttribute.newBuilder().setNamespaceUri(ANDROID).setName(name).setResourceId(id).setValue(Boolean.toString(value))
            .setCompiledItem(Item.newBuilder().setPrim(Primitive.newBuilder().setBooleanValue(value))).build();
    }

    public static void main(String[] args) throws Exception {
        Path directory = Path.of(args[0]);
        var manifest = XmlElement.newBuilder().setName("manifest")
            .addNamespaceDeclaration(XmlNamespace.newBuilder().setPrefix("android").setUri(ANDROID))
            .addAttribute(XmlAttribute.newBuilder().setName("package").setValue("com.gamebrain.bundleproof"))
            .addAttribute(number("versionCode", 0x0101021b, 17))
            .addChild(XmlNode.newBuilder().setElement(XmlElement.newBuilder().setName("uses-sdk")
                .addAttribute(number("minSdkVersion", 0x0101020c, 24))
                .addAttribute(number("targetSdkVersion", 0x01010270, 36))))
            .addChild(XmlNode.newBuilder().setElement(XmlElement.newBuilder().setName("application")
                .addAttribute(flag("hasCode", 0x0101000c, false))
                .addAttribute(flag("debuggable", 0x0101000f, Boolean.parseBoolean(args[1])))));
        Files.createDirectories(directory.resolve("manifest"));
        Files.write(directory.resolve("manifest/AndroidManifest.xml"), XmlNode.newBuilder().setElement(manifest).build().toByteArray());
        Files.createDirectories(directory.resolve("assets"));
        Files.writeString(directory.resolve("assets/bundle-proof.txt"), "GameBrain bundle verification fixture");
    }
}
