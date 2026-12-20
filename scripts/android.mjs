// Builds an Android APK with Gradle. Works on Windows, macOS and Linux.
// Usage: node scripts/android.mjs [debug|release]
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const variant = process.argv[2] === 'release' ? 'release' : 'debug';
const task = variant === 'release' ? 'assembleRelease' : 'assembleDebug';
const gradlew = process.platform === 'win32' ? 'gradlew.bat' : './gradlew';

if (!process.env.ANDROID_HOME && !process.env.ANDROID_SDK_ROOT && !existsSync(join('android', 'local.properties'))) {
  console.error('Android SDK not found. Install Android Studio, then set ANDROID_HOME (see README).');
  process.exit(1);
}

const result = spawnSync(gradlew, [task], { cwd: 'android', stdio: 'inherit', shell: process.platform === 'win32' });
if (result.status !== 0) process.exit(result.status ?? 1);

const apk = join('android', 'app', 'build', 'outputs', 'apk', variant);
console.log(`\nAPK written to ${apk}`);
