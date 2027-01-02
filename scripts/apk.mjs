// Build the offline Android app with the SDK alone. Local builds never look for the release key.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const [mode, file, extra] = process.argv.slice(2);
const verifyOnly = mode === '--verify-release';
const release = mode === '--release' || verifyOnly;
if ((mode && !release) || !!file !== verifyOnly || extra) throw Error('Usage: node scripts/apk.mjs [--release | --verify-release file.apk]');
const id = release ? 'com.boyugou.guandan' : 'com.boyugou.guandan.dev';
// SHA-256 of the public Android signing certificate, shared by all updates.
const certificate = '5789c9cc6d6f9328bc7569cdaffedb448f803e28cbede462c6474ec36878c842';
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (!/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(version)) throw Error('Use a numeric release version.');
const code = version.split('.').reduce((n, v) => n * 1000 + Number(v), 0);
const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
if (!sdk) throw Error('Set ANDROID_HOME to the Android SDK with Platform 36 and Build Tools 36.x installed.');
const versions = readdirSync(join(sdk, 'build-tools')).filter((v) => /^36\.\d+\.\d+$/.test(v));
const newest = versions.sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).at(-1);
if (!newest) throw Error('Install Android SDK Build Tools 36.x.');
const tools = join(sdk, 'build-tools', newest);
const platform = join(sdk, 'platforms/android-36/android.jar');
const bin = process.env.JAVA_HOME ? join(process.env.JAVA_HOME, 'bin') : '';
const suffix = process.platform === 'win32' ? '.exe' : '';
const run = (tool, args, env) => execFileSync(tool + suffix, args.map(String), {
  encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, ...env },
});
const jdk = (cmd, args, env) => run(join(bin, cmd), args, env);
const aapt = (...args) => run(join(tools, 'aapt2'), args);
const signer = (args, env) => jdk('java', ['--enable-native-access=ALL-UNNAMED', '-jar', join(tools, 'lib/apksigner.jar'), ...args], env);

function check(apk) {
  run(join(tools, 'zipalign'), ['-c', 4, apk]);
  const certs = signer(['verify', '--print-certs', apk]);
  const hashes = [...certs.matchAll(/Signer #\d+ certificate SHA-256 digest: (\w+)/g)].map((m) => m[1]);
  if (hashes.length !== 1 || (release && hashes[0] !== certificate)) throw Error('Unexpected signing certificate.');
  const info = aapt('dump', 'badging', apk);
  const app = info.split('\n')[0];
  const permissions = [...info.matchAll(/^uses-permission[^:]*: name='([^']+)'/gm)].map((m) => m[1]);
  if (!app.startsWith("package: name='" + id + "' ") || !app.includes(" versionName='" + version + "'")
      || !app.includes(" versionCode='" + code + "'") || info.includes('application-debuggable')
      || permissions.sort().join() !== 'android.permission.INTERNET,android.permission.VIBRATE') throw Error('Unexpected APK metadata or permissions.');
  console.log(id, version, code, 'signer SHA-256', hashes[0]);
}
if (verifyOnly) {
  check(resolve(file));
  process.exit(0);
}

const build = join(root, 'android/build');
const work = (...parts) => join(build, 'work', ...parts);
const dist = join(root, 'dist');
const chrome = /['"]chrome(\d+)['"]/.exec(readFileSync(join(root, 'vite.config.ts'), 'utf8'))?.[1];
if (!chrome || !existsSync(join(dist, 'index.html'))) throw Error('Check the Vite Chrome target and run npm run build first.');
rmSync(work(), { recursive: true, force: true });
for (const d of ['assets/web', 'classes', 'dex', 'java', 'res/mipmap-xxxhdpi']) mkdirSync(work(d), { recursive: true });
for (const name of readdirSync(dist)) {
  if (name === 'assets' || /\.(png|svg|webmanifest)$/.test(name)) {
    cpSync(join(dist, name), work('assets/web', name), { recursive: true, filter: (f) => !f.endsWith('.map') && !/-phone-[\w-]{8}\.\w+$/.test(f) });
  }
}
for (const name of ['LICENSE', 'NOTICE', 'licenses', 'THIRD_PARTY_NOTICES.md', 'THIRD_PARTY_NOTICES.en.md', 'PRIVACY.md', 'PRIVACY.en.md']) {
  cpSync(join(root, name), work('assets', name), { recursive: true });
}
const page = readFileSync(join(dist, 'index.html'), 'utf8');
if (!page.includes('<head>')) throw Error('Missing document head.');
// Route explicit share taps through Site. Never expose a Java object to the page.
const bridge = `<script>
Object.defineProperty(window, 'guandanApp', {value: Object.freeze({
  share(link) { location.href = 'guandan-share:' + encodeURIComponent(link) },
  awake(on) { location.href = 'guandan-awake:' + (on ? 'on' : 'off') }
})})
</script>`;
writeFileSync(work('assets/web/index.html'), page.replace('<head>', '<head>' + bridge));
cpSync(join(root, 'android/res'), work('res'), { recursive: true });
cpSync(join(root, 'art/icon-back.png'), work('res/mipmap-xxxhdpi/back.png'));
cpSync(join(root, 'art/icon-fore.png'), work('res/mipmap-xxxhdpi/face.png'));
cpSync(join(root, 'public/icon-192.png'), work('res/mipmap-xxxhdpi/icon.png'));
writeFileSync(work('res/values/web.xml'), '<resources><integer name="chrome">' + chrome + '</integer></resources>');
const manifest = readFileSync(join(root, 'android/AndroidManifest.xml'), 'utf8');
writeFileSync(work('AndroidManifest.xml'), manifest.replace('APP_ID', id));
aapt('compile', '--dir', work('res'), '-o', work('res.zip'));
aapt('link', '-I', platform, '-A', work('assets'), '--manifest', work('AndroidManifest.xml'),
  '--min-sdk-version', 26, '--target-sdk-version', 36, '--version-name', version, '--version-code', code,
  '--java', work('java'), '--custom-package', 'app.guandan', '-o', work('bare.apk'), work('res.zip'));
const files = (folder, ext) => readdirSync(folder, { recursive: true })
  .filter((name) => name.endsWith(ext)).map((name) => join(folder, name));
jdk('javac', ['--release', 17, '-encoding', 'UTF-8', '-classpath', platform, '-d', work('classes'),
  ...files(join(root, 'android/java'), '.java'), ...files(work('java'), '.java')]);
jdk('java', ['-cp', join(tools, 'lib/d8.jar'), 'com.android.tools.r8.D8', '--release', '--min-api', 26,
  '--lib', platform, '--output', work('dex'), ...files(work('classes'), '.class')]);
if (bin && !existsSync(join(bin, 'jar' + suffix)) && process.platform !== 'win32') {
  run('zip', ['-q', '-j', work('bare.apk'), work('dex/classes.dex')]);
} else {
  jdk('jar', ['uf', work('bare.apk'), '-C', work('dex'), 'classes.dex']);
}
run(join(tools, 'zipalign'), ['-f', 4, work('bare.apk'), work('aligned.apk')]);

const config = join(homedir(), '.config/guandan');
const key = release ? join(config, 'android.p12') : join(build, 'local.p12');
const pass = release ? readFileSync(join(config, 'android.password'), 'utf8').trim() : 'local-build';
const env = { KEY_PASSWORD: pass };
if (!release && !existsSync(key)) {
  jdk('keytool', ['-genkeypair', '-keystore', key, '-storetype', 'PKCS12', '-storepass:env', 'KEY_PASSWORD',
    '-alias', 'local', '-dname', 'CN=Guandan local build', '-keyalg', 'RSA', '-keysize', 2048, '-validity', 10000], env);
}
signer(['sign', '--ks', key, '--ks-pass', 'env:KEY_PASSWORD', '--v4-signing-enabled', 'false',
  '--out', work('signed.apk'), work('aligned.apk')], env);
check(work('signed.apk'));
const name = 'guandan-' + version + (release ? '' : '-dev') + '.apk';
renameSync(work('signed.apk'), join(build, name));
console.log('android/build/' + name);
