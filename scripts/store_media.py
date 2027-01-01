"""Upload and verify the reviewed gallery for one or more devices. Preserve unmatched assets."""
from hashlib import md5
from struct import unpack
import sys
import time
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from listing import LANGS, ROOT, VERSION, call, drafts, relation, save

DISPLAYS = {'iphone': 'APP_IPHONE_67', 'ipad': 'APP_IPAD_PRO_3GEN_129', 'mac': 'APP_DESKTOP', 'vision': 'APP_APPLE_VISION_PRO'}


def state(asset):
    return (asset['attributes'].get('assetDeliveryState') or {}).get('state')


def transfer(file, parent, asset):
    content = file.read_bytes()
    checksum = md5(content).hexdigest()
    if asset and state(asset) in {'COMPLETE', 'UPLOAD_COMPLETE'}:
        if asset['attributes']['sourceFileChecksum'] != checksum:
            raise ValueError('Different image already in the store for '+str(file))
        return checksum
    if not asset:
        asset = save('appScreenshots', dict(fileName=file.name, fileSize=len(content)),
                     appScreenshotSet=relation('appScreenshotSets', parent))
    if state(asset) == 'FAILED' or not asset['attributes']['uploadOperations']:
        raise RuntimeError(file.name, asset['attributes']['assetDeliveryState'])
    for operation in asset['attributes']['uploadOperations']:
        uri = urlsplit(operation['url'])
        if uri.scheme != 'https' or uri.username or uri.password or operation['method'] != 'PUT':
            raise ValueError('Unexpected upload destination')
        headers = {h['name']: h['value'] for h in operation['requestHeaders']}
        start = operation['offset']
        chunk = content[start:start+operation['length']]
        try:
            with urlopen(Request(operation['url'], method='PUT', headers=headers, data=chunk), timeout=80):
                pass
        except OSError as error:
            raise RuntimeError('Could not transfer '+file.name, type(error).__name__) from None
    save('appScreenshots', dict(uploaded=True, sourceFileChecksum=checksum), asset)
    return checksum


def gallery(locale, device):
    folder = ROOT / 'release/store' / ('en' if locale == 'en-US' else '') / device
    files = sorted(folder.glob('*.png'))
    names = (['1-table.png', '2-select.png', '3-home.png'] if device == 'vision' else
             ['1-bomb.png', '2-home.png', '3-turn.png', '4-room.png', '5-end.png'])
    if [f.name for f in files] != names:
        raise ValueError('Incomplete gallery in '+str(folder))
    expected = {'iphone': (2868, 1320), 'ipad': (2752, 2064), 'mac': (2880, 1800), 'vision': (3840, 2160)}[device]
    for file in files:
        with file.open('rb') as image:
            header = image.read(26)
        if header[:8] != b'\x89PNG\r\n\x1a\n' or unpack('>II', header[16:24]) != expected or header[25] != 2:
            raise ValueError('Expected RGB PNG of size '+str(expected)+' at '+str(file))
    return files


def upload(locale, device, localization):
    files = gallery(locale, device)
    folder = files[0].parent
    sets = call('appStoreVersionLocalizations/'+localization+'/appScreenshotSets')
    display = DISPLAYS[device]
    existing = next((s for s in sets if s['attributes']['screenshotDisplayType'] == display), None)
    if not existing:
        existing = save('appScreenshotSets', dict(screenshotDisplayType=display),
                        appStoreVersionLocalization=relation('appStoreVersionLocalizations', localization))
    path = 'appScreenshotSets/'+existing['id']+'/appScreenshots'
    rows = call(path)
    if [a['attributes']['fileName'] for a in rows] != [f.name for f in files[:len(rows)]]:
        raise ValueError('Unexpected order or extra images')
    expected = []
    for i, file in enumerate(files):
        expected.append(transfer(file, existing['id'], rows[i] if i < len(rows) else None))
        print(folder.name, file.name, flush=True)
    for _ in range(60):
        rows = call(path)
        for row in rows:
            if state(row) == 'FAILED':
                raise ValueError(row['attributes']['assetDeliveryState'])
        if len(rows) == len(files) and all(state(r) == 'COMPLETE' for r in rows):
            if [r['attributes']['sourceFileChecksum'] for r in rows] != expected:
                raise ValueError('Check the order and contents of '+str(folder))
            print(folder.name, 'verified', flush=True)
            return
        time.sleep(4)
    raise TimeoutError('Apple is still processing '+str(folder))


if __name__ == '__main__':
    apply = sys.argv[1:2] == ['--apply']
    devices = sys.argv[2 if apply else 1:] or ['iphone', 'ipad', 'mac']
    if not set(devices) <= DISPLAYS.keys():
        raise ValueError('Unknown device')
    for device in devices:
        for locale in LANGS:
            print(locale, device, len(gallery(locale, device)), 'images verified')
    if not apply:
        sys.exit(0)
    if 'vision' in devices and devices != ['vision']:
        raise ValueError('Run the visionOS gallery separately')
    _, versions = drafts(spatial=devices == ['vision'])
    for device in devices:
        v = versions[{'mac': 'MAC_OS', 'vision': 'VISION_OS'}.get(device, 'IOS')]
        if v['attributes']['versionString'] != VERSION:
            raise ValueError('The version does not match package.json')
        for loc in call('appStoreVersions/'+v['id']+'/appStoreVersionLocalizations', {'limit': 50}):
            if loc['attributes']['locale'] in LANGS:
                upload(loc['attributes']['locale'], device, loc['id'])
