"""Exercise the offline privacy inventory on both Apple bundle layouts."""
from pathlib import Path
import plistlib
import sys
from tempfile import TemporaryDirectory
import unittest

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'scripts'))
import privacy


class Inventory(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.app = Path(temp.name)/'Guandan.app'
        self.manifest = plistlib.loads((ROOT/'apple/App/PrivacyInfo.xcprivacy').read_bytes())

    def fixture(self, mac=False):
        package = self.app/'Contents' if mac else self.app
        root = package/'Resources' if mac else package
        (root/'web').mkdir(parents=True)
        info = dict(CFBundleIdentifier='com.boyugou.guandan', NSLocalNetworkUsageDescription='Host over Wi-Fi')
        (package/'Info.plist').write_bytes(plistlib.dumps(info, fmt=plistlib.FMT_BINARY))
        (root/'PrivacyInfo.xcprivacy').write_bytes(plistlib.dumps(self.manifest))
        for lang, warning in [('zh-Hans', '不加密'), ('en', 'unencrypted')]:
            folder = root/(lang+'.lproj')
            folder.mkdir()
            (folder/'InfoPlist.strings').write_bytes(plistlib.dumps(dict(NSLocalNetworkUsageDescription=warning)))
        (root/'bridge.js').write_text("tell('erase')")
        (root/'web/index.html').write_text('隐私选项 Privacy choices 清除本机数据 Clear local game data '+privacy.SUPPORT+' '+privacy.SUPPORT+'en/')
        (root/'web/game.js').write_text(str(sorted(privacy.RELAYS | privacy.STUN))+"; const action = {turn:move}")
        with (root/'web/game.js').open('a') as f:
            f.write(f"; const form = '{privacy.SUPPORT}', report = '#conduct', link = 'contact-developer'")
        return root

    def test_policy_link_alone_cannot_activate_support(self):
        root = self.fixture()
        js = root/'web/game.js'
        js.write_text(js.read_text().replace(privacy.SUPPORT, 'https://different.example.org/'))
        with self.assertRaisesRegex(ValueError, 'support'):
            privacy.inspect_app(self.app)

    def test_phone_and_extra_route(self):
        root = self.fixture()
        privacy.inspect_app(self.app)
        (root/'web/chunk.js').write_text('const next = "turns:extra.example.org:3478"')
        with self.assertRaisesRegex(ValueError, 'endpoints'):
            privacy.inspect_app(self.app)

    def test_mac_and_localization(self):
        root = self.fixture(mac=True)
        privacy.inspect_app(self.app)
        strings = root/'zh-Hans.lproj/InfoPlist.strings'
        strings.write_bytes(plistlib.dumps(dict(NSLocalNetworkUsageDescription='开房')))
        with self.assertRaisesRegex(ValueError, 'zh-Hans'):
            privacy.inspect_app(self.app)

    def test_permissions(self):
        file = self.fixture()/'Info.plist'
        info = plistlib.loads(file.read_bytes())
        file.write_bytes(plistlib.dumps(dict(info, NSMicrophoneUsageDescription='Capture')))
        with self.assertRaisesRegex(ValueError, 'permissions'):
            privacy.inspect_app(self.app)

    def test_manifest(self):
        privacy.check_manifest(self.manifest)
        for field, value in [('NSPrivacyTracking', True), ('NSPrivacyTrackingDomains', ['example.org']),
                             ('NSPrivacyAccessedAPITypes', []), ('NSPrivacyCollectedDataTypes', [])]:
            with self.subTest(field=field), self.assertRaises(ValueError):
                privacy.check_manifest({**self.manifest, field:value})
        self.manifest['NSPrivacyCollectedDataTypes'][0]['NSPrivacyCollectedDataTypeTracking'] = True
        with self.assertRaisesRegex(ValueError, 'linkage'):
            privacy.check_manifest(self.manifest)
