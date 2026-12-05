import java.io.InputStream;
import java.nio.file.Path;
import java.security.CodeSigner;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.Set;
import java.util.jar.JarEntry;
import java.util.jar.JarFile;
import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;
import org.w3c.dom.Element;

class AndroidBundleAudit {
    private static final String ANDROID = "http://schemas.android.com/apk/res/android";
    private static final long MAX_UNCOMPRESSED_BYTES = 4L * 1024 * 1024 * 1024;

    private static void require(boolean condition, String message) {
        if (!condition) throw new IllegalArgumentException(message);
    }

    private static void verifySignature(Path bundle, String expectedFingerprint) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        Set<String> names = new HashSet<>();
        byte[] buffer = new byte[64 * 1024];
        int verifiedEntries = 0;
        long total = 0;
        try (JarFile jar = new JarFile(bundle.toFile(), true)) {
            var entries = jar.entries();
            while (entries.hasMoreElements()) {
                JarEntry entry = entries.nextElement();
                String name = entry.getName();
                require(names.add(name), "The bundle has duplicate archive entries.");
                if (entry.isDirectory() || name.equals("META-INF/MANIFEST.MF") ||
                    name.matches("META-INF/[^/]+\\.(SF|RSA|DSA|EC)")) continue;
                try (InputStream source = jar.getInputStream(entry)) {
                    int count;
                    while ((count = source.read(buffer)) != -1) {
                        total += count;
                        require(total <= MAX_UNCOMPRESSED_BYTES, "The expanded bundle exceeds the 4 GiB verification limit.");
                    }
                }
                CodeSigner[] signers = entry.getCodeSigners();
                require(signers != null && signers.length == 1, "Every bundle file must have one verified signer.");
                var certificate = signers[0].getSignerCertPath().getCertificates().get(0);
                String fingerprint = HexFormat.of().formatHex(digest.digest(certificate.getEncoded()));
                require(fingerprint.equals(expectedFingerprint), "The bundle signer does not match the expected upload certificate.");
                verifiedEntries++;
            }
        }
        require(verifiedEntries > 0, "The bundle has no signed content.");
    }

    private static String value(Element element, String name) {
        return element.getAttributeNS(ANDROID, name);
    }

    private static int number(Element element, String name, int fallback) {
        var text = element == null ? "" : value(element, name);
        if (text.isEmpty()) return fallback;
        require(text.matches("[1-9][0-9]{0,9}"), "The manifest requires numeric SDK levels and a positive version code.");
        return Integer.parseInt(text);
    }

    private static String manifestEvidence(Path manifestPath, String expectedPackage) throws Exception {
        var factory = DocumentBuilderFactory.newInstance();
        factory.setNamespaceAware(true);
        factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
        factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
        Element manifest = factory.newDocumentBuilder().parse(manifestPath.toFile()).getDocumentElement();
        require(manifest.getTagName().equals("manifest"), "The base module has no Android manifest.");
        require(manifest.getAttribute("package").equals(expectedPackage), "The bundle package name does not match the expected application.");
        var applications = manifest.getElementsByTagName("application");
        require(applications.getLength() == 1, "The base manifest requires one application.");
        Element app = (Element) applications.item(0);
        for (String flag : new String[]{"debuggable", "testOnly"}) {
            var setting = value(app, flag);
            require(setting.isEmpty() || setting.equals("false"), "Choose a bundle without debuggable or test-only settings.");
        }
        Element sdk = (Element) manifest.getElementsByTagName("uses-sdk").item(0);
        int min = number(sdk, "minSdkVersion", 1);
        int target = number(sdk, "targetSdkVersion", min);
        int code = number(manifest, "versionCode", 0);
        require(code > 0 && target >= min, "The manifest requires a version code and a valid minimum and target SDK.");
        return "{\"versionCode\":" + code + ",\"minSdk\":" + min + ",\"targetSdk\":" + target + "}";
    }

    public static void main(String[] args) {
        try {
            if (args[0].equals("signature")) {
                verifySignature(Path.of(args[1]), args[2]);
            } else {
                System.out.println(manifestEvidence(Path.of(args[1]), args[2]));
            }
        } catch (IllegalArgumentException error) {
            System.err.println("Bundle audit: " + error.getMessage());
            System.exit(1);
        } catch (Exception error) {
            System.err.println("Bundle audit: The Android App Bundle signature or manifest could not be verified.");
            System.exit(1);
        }
    }
}
