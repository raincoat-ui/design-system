// Every dependency, of the modules and of the build itself, is locked to the versions in the
// lockfiles (gradle.lockfile and buildscript-gradle.lockfile). After changing one, run
// `pnpm gradle:lock`. See docs/adr/0023-gradle-dependencies.md.
buildscript {
    configurations.classpath { resolutionStrategy.activateDependencyLocking() }
}

plugins {
    alias(libs.plugins.android.library) apply false
    alias(libs.plugins.kotlin.jvm) apply false
    alias(libs.plugins.kotlin.compose) apply false
    alias(libs.plugins.licensee) apply false
}

// The Android build uses one native tool, aapt2, which has a file for each operating system. A build
// downloads only its own, so `pnpm gradle:lock` runs this to have the checksums of all three in
// gradle/verification-metadata.xml, wherever it is run.
tasks.register("resolveToolsForEveryPlatform") {
    // The version that the Android plugin brings, by the library that has the same one.
    val version = buildscript.configurations.named("classpath").map { classpath ->
        classpath.incoming.resolutionResult.allComponents
            .mapNotNull { it.moduleVersion }
            .single { it.group == "com.android.tools.build" && it.name == "aapt2-proto" }
            .version
    }
    val tools = listOf("linux", "osx", "windows").map { system ->
        configurations.detachedConfiguration().apply {
            isTransitive = false
            dependencies.addLater(
                version.map { project.dependencies.create("com.android.tools.build:aapt2:$it:$system@jar") },
            )
        }
    }
    inputs.files(tools).withPropertyName("tools").withNormalizer(ClasspathNormalizer::class)
    doLast { inputs.files.forEach { logger.lifecycle(it.name) } }
}

// What every published module shares: where a release is staged, and the facts about the
// project in each module's POM. A module opts in by applying the maven-publish plugin.
subprojects {
    dependencyLocking {
        lockAllConfigurations()
        lockMode.set(LockMode.STRICT)
    }

    // Every JAR carries the license text and the notices.
    tasks.withType<Jar>().configureEach {
        metaInf { from(rootProject.files("LICENSE", "NOTICE")) }
    }

    pluginManager.withPlugin("maven-publish") {
        configure<PublishingExtension> {
            repositories {
                // A release is staged here. tools/release/maven-repo.mjs then adds it to the
                // Maven repository served by GitHub Pages.
                maven {
                    name = "staging"
                    url = uri(rootProject.layout.buildDirectory.dir("release/maven"))
                }
            }
            publications.withType<MavenPublication>().configureEach {
                pom {
                    name.set(provider { "Raincoat ${project.name}" })
                    description.set(provider { project.description })
                    url.set("https://raincoat-ui.github.io/design-system/")
                    licenses {
                        license {
                            name.set("Apache-2.0")
                            url.set("https://www.apache.org/licenses/LICENSE-2.0.txt")
                        }
                    }
                    developers {
                        developer {
                            name.set("The Raincoat authors")
                            url.set("https://github.com/raincoat-ui")
                        }
                    }
                    scm {
                        url.set("https://github.com/raincoat-ui/design-system")
                        connection.set("scm:git:https://github.com/raincoat-ui/design-system.git")
                    }
                }
            }
        }
    }
}

// The visual snapshots of the Compose components, in packages/android/ui/src/test/kotlin/.../
// snapshots, compare what they draw with the baselines in packages/android/ui/src/test/
// __screenshots__, in CI only, and write what they drew to packages/android/ui/build/snapshots.
// Every component spec with an Android implementation needs a snapshot test. See
// docs/adr/0019-visual-snapshots.md. This is test configuration only. It is here rather than in
// the module's build file, where any change counts as a change to what the module ships
// (.changeset/config.json).
project(":ui") {
    tasks.withType<Test>().configureEach {
        val baselines = layout.projectDirectory.dir("src/test/__screenshots__")
        val specs = rootProject.layout.projectDirectory.dir("specs/components")
        inputs.files(fileTree(baselines))
            .withPropertyName("snapshotBaselines")
            .withPathSensitivity(PathSensitivity.RELATIVE)
        inputs.files(fileTree(specs) { include("*/spec.yaml") })
            .withPropertyName("componentSpecs")
            .withPathSensitivity(PathSensitivity.RELATIVE)
        systemProperty("raincoat.specs", specs.asFile.absolutePath)
        systemProperty("raincoat.snapshots.baselines", baselines.asFile.absolutePath)
        systemProperty("raincoat.snapshots.output", layout.buildDirectory.dir("snapshots").get().asFile.absolutePath)
        // CI sets CI. Only CI compares, because the baselines are drawn there (CONTRIBUTING.md).
        systemProperty("raincoat.snapshots.compare", providers.environmentVariable("CI").isPresent.toString())
    }
}
