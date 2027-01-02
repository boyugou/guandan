"""Offline contract tests for release tools. Never use a real store or credentials here."""
from copy import deepcopy
from hashlib import md5
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import MagicMock, call, patch
from urllib.error import HTTPError, URLError

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
import store_media as media
import testflight as beta


def reservation(name='shot'):
    return dict(id=name, attributes=dict(
        fileName='3-home.png', fileSize=6, assetDeliveryState=dict(state='AWAITING_UPLOAD'),
        uploadOperations=[dict(url='https://upload.invalid/part?signature=private', method='PUT',
                               requestHeaders=[], offset=start, length=3) for start in (0, 3)]))


class Screenshots(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.file = Path(tmp.name).resolve() / '3-home.png'
        self.file.write_bytes(b'abcdef')
        self.row = reservation()
        self.net = self.mock(media, 'urlopen')
        self.wait = self.mock(media.time, 'sleep')
        self.api = self.mock(media, 'call')
        self.save = self.mock(media, 'save')
        self.save.return_value = self.row

    def mock(self, obj, name):
        change = patch.object(obj, name)
        self.addCleanup(change.stop)
        return change.start()

    def test_retry_only_the_interrupted_part(self):
        self.net.side_effect = [MagicMock(), URLError('connection lost'),
                                HTTPError('private', 503, 'busy', {}, None), MagicMock()]
        digest = media.transfer(self.file, 'set', None)
        self.assertEqual(digest, md5(b'abcdef').hexdigest())
        self.assertEqual([c.args[0].data for c in self.net.call_args_list], [b'abc', b'def', b'def', b'def'])
        self.assertEqual(self.wait.call_args_list, [call(1), call(2)])
        self.assertEqual(self.save.call_count, 2)
        self.save.assert_called_with('appScreenshots', dict(uploaded=True, sourceFileChecksum=digest), self.row)
        self.api.assert_not_called()

    def test_no_retry_or_signed_url_in_a_permanent_error(self):
        self.net.side_effect = HTTPError('private', 403, 'private', {}, None)
        with self.assertRaisesRegex(RuntimeError, '403') as error:
            media.transfer(self.file, 'set', None)
        self.assertNotIn('private', str(error.exception))
        self.assertEqual(self.net.call_count, 1)
        self.wait.assert_not_called()
        self.assertEqual(self.save.call_count, 1)

    def interrupt(self):
        self.net.side_effect = TimeoutError()
        with self.assertRaises(RuntimeError):
            media.transfer(self.file, 'set', None)
        self.assertEqual(self.net.call_count, 4)
        self.net.side_effect = None
        self.row['attributes']['uploadOperations'] = None
        self.save.reset_mock()

    def test_replace_only_an_explicit_matching_interrupted_tail(self):
        self.interrupt()
        with self.assertRaisesRegex(RuntimeError, '--replace-pending'):
            media.transfer(self.file, 'set', self.row)
        self.api.assert_not_called()
        self.api.return_value = [self.row]
        self.save.return_value = reservation('fresh')
        media.transfer(self.file, 'set', self.row, self.file)
        self.assertEqual(self.api.call_args_list, [
            call('appScreenshotSets/set/appScreenshots'), call('appScreenshots/shot', method='DELETE')])
        self.assertEqual(self.save.call_count, 2)

    def test_preserve_other_sets_edited_files_and_owned_but_changed_rows(self):
        self.interrupt()
        for key, value in [('sourceFileChecksum', 'present'), ('fileSize', 7), ('fileName', 'other.png'),
                           ('assetDeliveryState', {'state': 'FAILED'})]:
            changed = deepcopy(self.row)
            changed['attributes'][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                media.transfer(self.file, 'set', changed, self.file)
        with self.assertRaises(ValueError):
            media.transfer(self.file, 'other', self.row, self.file)
        with self.assertRaises(ValueError):
            media.transfer(self.file, 'set', reservation('other'), self.file)
        self.file.write_bytes(b'fedcba')
        with self.assertRaises(ValueError):
            media.transfer(self.file, 'set', self.row, self.file)
        self.api.assert_not_called()
        self.save.assert_not_called()

    def test_preserve_later_uploads_and_a_concurrent_commit(self):
        self.interrupt()
        finished = deepcopy(self.row)
        finished['attributes']['assetDeliveryState']['state'] = 'COMPLETE'
        for rows in ([self.row, reservation('other')], [finished], []):
            self.api.return_value = rows
            with self.assertRaises(ValueError):
                media.transfer(self.file, 'set', self.row, self.file)
        self.assertFalse(any(c.kwargs for c in self.api.call_args_list))
        self.save.assert_not_called()

    def test_lost_commit_response_never_allows_replacement(self):
        self.save.side_effect = [self.row, TimeoutError()]
        with self.assertRaises(TimeoutError):
            media.transfer(self.file, 'set', None)
        self.row['attributes']['uploadOperations'] = None
        with self.assertRaises(ValueError):
            media.transfer(self.file, 'set', self.row, self.file)
        self.api.assert_not_called()

    def test_no_access_to_an_unknown_pending_reservation(self):
        self.row['attributes']['uploadOperations'] = None
        with self.assertRaises(ValueError):
            media.transfer(self.file, 'set', self.row, self.file)
        self.api.assert_not_called()
        self.save.assert_not_called()

    def test_complete_assets_are_read_only(self):
        attrs = self.row['attributes']
        attrs.update(assetDeliveryState=dict(state='COMPLETE'), sourceFileChecksum=md5(b'abcdef').hexdigest())
        self.assertEqual(media.transfer(self.file, 'set', self.row, self.file), attrs['sourceFileChecksum'])
        self.file.write_bytes(b'edited')
        with self.assertRaises(ValueError):
            media.transfer(self.file, 'set', self.row, self.file)
        self.api.assert_not_called()
        self.save.assert_not_called()
        self.net.assert_not_called()


class TestFlight(unittest.TestCase):
    def setUp(self):
        output = patch.object(beta, 'print', create=True)
        output.start()
        self.addCleanup(output.stop)
        group = dict(id='g', attributes=dict(name='Owner', isInternalGroup=True, hasAccessToAllBuilds=True,
                                            iosBuildsAvailableForAppleSiliconMac=False, iosBuildsAvailableForAppleVision=False))
        build = dict(id='b', attributes=dict(processingState='VALID'))
        self.data = {'apps/a/betaGroups': [group], 'betaGroups/g': group,
                     'betaGroups/g/betaTesters': [dict(attributes=dict(email='owner'))],
                     'builds': [build], 'builds/b/buildBetaDetail': dict(attributes=dict(internalBuildState='IN_BETA_TESTING')),
                     'betaGroups/g/builds': [build], 'builds/b/betaBuildLocalizations': [
                         dict(attributes=dict(locale=locale, whatsNew='Existing note')) for locale in beta.LANGS]}
        api = patch.object(beta, 'call', side_effect=lambda path, params=None: self.data[path])
        api.start()
        self.addCleanup(api.stop)
        save = patch.object(beta, 'save')
        self.save = save.start()
        self.addCleanup(save.stop)

    def test_read_only_verification(self):
        beta.verify('a', 'IOS', '1', 'owner')
        for path in ('apps/a/betaGroups', 'betaGroups/g/betaTesters', 'builds/b/betaBuildLocalizations'):
            with self.subTest(path=path), patch.dict(self.data, {path: []}), self.assertRaises(ValueError):
                beta.verify('a', 'IOS', '1', 'owner')
        self.data['betaGroups/g']['attributes']['iosBuildsAvailableForAppleVision'] = True
        with self.assertRaises(ValueError):
            beta.verify('a', 'IOS', '1', 'owner')
        self.save.assert_not_called()

    def test_verify_members_before_any_write(self):
        self.data['betaGroups/g/betaTesters'].append(dict(attributes=dict(email='another')))
        with self.assertRaises(ValueError):
            beta.internal('a', 'owner', configure=True)
        self.save.assert_not_called()

    def test_localized_room_checks_match_the_platform(self):
        for platform in ('IOS', 'MAC_OS', 'VISION_OS'):
            for locale, controls, classic in [
                ('zh-Hans', ('手牌两端', '下一副', '六人桌', '移出房间', '只用中转', '举报玩家', '先询问', '只看上一轮', '打字', '麦克风', '录音权限'), '经典牌桌'),
                ('en-US', ('both ends', 'Next round', '6 players', 'Remove', 'Relay only', 'Report a player', 'Ask first',
                           'Last trick', 'typed chat', 'microphone', 'recording permission'), 'Classic table'),
            ]:
                with self.subTest(platform=platform, locale=locale):
                    text = beta.instructions(platform, locale)
                    self.assertEqual(classic in text, platform == 'VISION_OS')
                    self.assertEqual('iPhone' in text, platform == 'IOS')
                    for expected in controls:
                        self.assertIn(expected, text)

    def test_notes_write_only_to_the_validated_build_and_read_back(self):
        self.save.side_effect = lambda _, attrs, row: row['attributes'].update(attrs)
        beta.verify('a', 'VISION_OS', '1', 'owner', set_notes=True)
        self.assertEqual(self.save.call_count, 2)
        self.assertTrue(all(c.args[0] == 'betaBuildLocalizations' for c in self.save.call_args_list))
        self.assertIn('Classic', self.data['builds/b/betaBuildLocalizations'][0]['attributes']['whatsNew'])
