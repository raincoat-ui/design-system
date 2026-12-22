// The oldest version that each of these libraries may have in the three Gradle builds, applied by
// the settings file of each. They come with the Android Gradle plugin and with test libraries,
// which ask for versions with known vulnerabilities. None of them ships with Raincoat, and what is
// published names none of them.
//
// The vulnerability scan says when one is needed. A line can go once the scan passes without it:
// remove it, run `pnpm gradle:lock`, then `pnpm gradle:scan`.
val oldest = mapOf(
    "com.google.guava:guava" to "33.7.2-jre",
    "com.google.protobuf:protobuf-javalite" to "3.25.5",
    "org.apache.commons:commons-lang3" to "3.18.0",
    "org.apache.httpcomponents:httpclient" to "4.5.13",
    "org.bitbucket.b_c:jose4j" to "0.9.6",
    "org.bouncycastle:bcpkix-jdk18on" to "1.85",
    "org.bouncycastle:bcprov-jdk18on" to "1.85",
    "org.bouncycastle:bcutil-jdk18on" to "1.85",
    "org.codehaus.plexus:plexus-utils" to "3.6.1",
    "org.jdom:jdom2" to "2.0.6.1",
    "org.jsoup:jsoup" to "1.23.2",
)

fun numbers(version: String) = version.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }

fun isOlder(version: String, than: String): Boolean {
    val (left, right) = numbers(version) to numbers(than)
    return (0 until maxOf(left.size, right.size))
        .map { (left.getOrElse(it) { 0 }).compareTo(right.getOrElse(it) { 0 }) }
        .firstOrNull { it != 0 }
        ?.let { it < 0 } ?: false
}

// Only what asks for an older version is changed, so a plugin that brings a newer one keeps it. This
// is a rule for resolving, which is not part of what a module publishes, as a constraint would be.
fun Configuration.patch() = resolutionStrategy.eachDependency {
    val version = oldest["${requested.group}:${requested.name}"] ?: return@eachDependency
    if (isOlder(requested.version.orEmpty(), than = version)) {
        useVersion(version)
        because("older versions have known vulnerabilities")
    }
}

gradle.beforeProject {
    buildscript.configurations.configureEach { patch() }
    configurations.configureEach { patch() }
}
