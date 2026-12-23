import org.gradle.api.cache.Cleanup

// For CI, which copies this to ~/.gradle/init.d wherever it saves Gradle's downloads for later runs.
//
// Gradle deletes a download that no build has used for 30 days. Checking the checksum of a POM does
// not count as using it, so it also deletes POMs that every build checks. A run online downloads
// them again. A run offline, as CI's are when the cache matches the build files, reports a plugin
// that "was not found".
beforeSettings {
    caches {
        cleanup.set(Cleanup.DISABLED)
    }
}
