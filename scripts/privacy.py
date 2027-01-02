"""Compare Guandan's packaged Apple apps to the reviewed privacy inventory. No network access."""
from pathlib import Path
import plistlib
import re
import subprocess
import sys

KIND = 'NSPrivacyCollectedDataType'
DATA = {'GameplayContent', 'EmailsOrTextMessages', 'UserID', 'OtherDiagnosticData', 'DeviceID', 'CustomerSupport'}
STUN = {'stun:stun.cloudflare.com:3478'}
RELAYS = {'wss://guandan-rooms.boyugou.workers.dev'}
SUPPORT = 'https://guandan-support.boyugou.workers.dev/'
# Literal online room addresses only. A LAN guest builds its ws:// address from its own page.
ADDRESS = re.compile(r"""["'`]((?:wss?://|stuns?:|turns?:)[\w.:\[\]-]+(?:/[\w./-]*)?)""")


def require(ok, what):
    if not ok:
        raise ValueError(what)


def check_manifest(manifest):
    require(manifest.get('NSPrivacyTracking') is False and manifest.get('NSPrivacyTrackingDomains') == [],
            'Unexpected tracking declaration')
    reasons = manifest.get('NSPrivacyAccessedAPITypes')
    require(reasons == [dict(NSPrivacyAccessedAPIType='NSPrivacyAccessedAPICategorySystemBootTime',
                             NSPrivacyAccessedAPITypeReasons=['35F9.1'])], 'Review required-reason APIs')
    data = manifest.get(KIND+'s', [])
    require(len(data) == len(DATA) and {row[KIND] for row in data} == {KIND+t for t in DATA},
            'Reconcile collected types with the App Store privacy answers')
    for row in data:
        require(row.get(KIND+'Linked') is True and row.get(KIND+'Tracking') is False and
                row.get(KIND+'Purposes') == [KIND+'PurposeAppFunctionality'], 'Review linkage or purpose of '+row[KIND])


def strings(path):
    try:
        return plistlib.loads(path.read_bytes())
    except plistlib.InvalidFileException:  # Xcode can also emit OpenStep .strings files
        return plistlib.loads(subprocess.check_output(['plutil', '-convert', 'xml1', '-o', '-', str(path)]))


def inspect_app(app):
    mac = (app/'Contents').is_dir()
    bundle = app/'Contents' if mac else app
    resources = bundle/'Resources' if mac else bundle
    info = plistlib.loads((bundle/'Info.plist').read_bytes())
    require(info.get('CFBundleIdentifier') == 'com.boyugou.guandan', 'Wrong app')
    usage = 'NSLocalNetworkUsageDescription'
    require({k for k in info if k.endswith('UsageDescription')} == {usage} and info[usage], 'Review system permissions')
    for locale, warning in [('en', 'unencrypted'), ('zh-Hans', '不加密')]:
        localized = strings(resources/(locale+'.lproj')/'InfoPlist.strings')
        require(warning in localized.get(usage, ''), 'Review local network explanation for '+locale)
    check_manifest(plistlib.loads((resources/'PrivacyInfo.xcprivacy').read_bytes()))
    require('erase' in (resources/'bridge.js').read_text(), 'Missing local data deletion bridge')
    web = resources/'web'
    require((web/'index.html').is_file() and not (web/'sw.js').exists(), 'Review the packaged web client')
    scripts = '\n'.join(f.read_text() for f in web.rglob('*') if f.suffix in ('.js', '.mjs', '.html'))
    for label in ('隐私选项', 'Privacy choices', '清除本机数据', 'Clear local game data'):
        require(label in scripts, 'Missing local policy or control for '+label)
    # The policies also mention the form. A link in prose alone cannot prove the game can open it.
    require(any(q + SUPPORT + q in scripts for q in ("'", '"', '`')) and '#conduct' in scripts
            and SUPPORT+'en/' in scripts and 'contact-developer' in scripts, 'Review private support URLs')
    found = set(ADDRESS.findall(scripts))
    require(found == STUN | RELAYS, 'Review online endpoints. Difference '+str(sorted(found ^ (STUN | RELAYS))))
    return info.get('CFBundleVersion'), sorted(found)


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit('Pass one or more paths to a built Guandan.app')
    for path in sys.argv[1:]:
        try:
            build, addresses = inspect_app(Path(path))
        except (OSError, KeyError, ValueError, plistlib.InvalidFileException, subprocess.CalledProcessError) as e:
            raise SystemExit(f'{path} failed the privacy check. {e}') from None
        print(path, build, *addresses, sep='\n  ')
    print('Check actual provider configuration and data practices against the submitted privacy label.')
