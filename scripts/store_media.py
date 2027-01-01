"""Upload and verify the reviewed gallery for one or more devices. Preserve unmatched assets."""
import argparse
from hashlib import md5, sha256
from pathlib import Path
from struct import unpack
import time
from urllib.error import HTTPError
from urllib.parse import urlsplit
from urllib.request import Request, urlopen

from listing import LANGS, ROOT, VERSION, call, drafts, relation, save

DISPLAYS = {'iphone': 'APP_IPHONE_67', 'ipad': 'APP_IPAD_PRO_3GEN_129', 'mac': 'APP_DESKTOP', 'vision': 'APP_APPLE_VISION_PRO'}


def state(asset):
    return (asset['attributes'].get('assetDeliveryState') or {}).get('state')


def put(operation, content, name):
    uri = urlsplit(operation['url'])
    if uri.scheme != 'https' or not uri.hostname or uri.username or uri.password or operation['method'] != 'PUT':
        raise ValueError('Unexpected upload destination')
    headers = {h['name']: h['value'] for h in operation['requestHeaders']}
    start, length = operation['offset'], operation['length']
    if start < 0 or length < 1 or start + length > len(content):
        raise ValueError('Invalid upload range')
    chunk = content[start:start+length]
    # Apple allows a part to be sent again until the reservation has been committed.
    # Never log the signed URL or retry the reservation and commit requests.
    for attempt in range(4):
        try:
            request = Request(operation['url'], method='PUT', headers=headers, data=chunk)
            with urlopen(request, timeout=80):
                return
        except OSError as error:
            code = error.code if isinstance(error, HTTPError) else None
            if isinstance(error, HTTPError):
                error.close()
            if attempt == 3 or code not in {None, 408, 429, 500, 502, 503, 504}:
                raise RuntimeError('Could not transfer '+name, code or type(error).__name__) from None
            time.sleep(2**attempt)


def transfer(file, parent, asset, replace=None):
    content = file.read_bytes()
    checksum = md5(content).hexdigest()
    # Keep only a fingerprint of our own reservation beside the ignored gallery.
    receipt = file.with_name('.'+file.name+'.pending')

    def fingerprint(row):
        return sha256((parent+'/'+row['id']+'/'+file.name).encode() + content).hexdigest()

    def pending(row):
        attrs = row['attributes']
        return (state(row) == 'AWAITING_UPLOAD' and attrs.get('sourceFileChecksum') is None
                and attrs.get('fileName') == file.name and attrs.get('fileSize') == len(content)
                and receipt.is_file() and receipt.read_text() == fingerprint(row))

    if asset and state(asset) in {'COMPLETE', 'UPLOAD_COMPLETE'}:
        if asset['attributes']['sourceFileChecksum'] != checksum:
            raise ValueError('Different image already in the store for '+str(file))
        return checksum
    if asset:
        if not pending(asset):
            raise ValueError('Unrecognized or changed reservation for '+str(file))
        if not asset['attributes'].get('uploadOperations'):
            if file.resolve() != replace:
                raise RuntimeError('Interrupted upload. Inspect the draft before using --replace-pending '+str(file))
            # Only a trailing slot can be recreated without changing the gallery order.
            rows = call('appScreenshotSets/'+parent+'/appScreenshots')
            if not rows or rows[-1]['id'] != asset['id'] or not pending(rows[-1]) or rows[-1]['attributes'].get('uploadOperations'):
                raise ValueError('Reservation changed. Check the gallery for '+str(file))
            call('appScreenshots/'+asset['id'], method='DELETE')
            asset = None
    if not asset:
        asset = save('appScreenshots', dict(fileName=file.name, fileSize=len(content)),
                     appScreenshotSet=relation('appScreenshotSets', parent))
        receipt.write_text(fingerprint(asset))
    if not pending(asset) or not asset['attributes'].get('uploadOperations'):
        raise RuntimeError('Missing upload operations for '+str(file))
    for operation in asset['attributes']['uploadOperations']:
        put(operation, content, file.name)
    # Once a commit is attempted, even a lost response must never authorize deletion.
    receipt.unlink()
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


def upload(locale, device, localization, replace):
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
        expected.append(transfer(file, existing['id'], rows[i] if i < len(rows) else None, replace))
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
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true')
    parser.add_argument('--replace-pending', type=Path, metavar='PNG',
                        help='Recreate only this interrupted, uncommitted reservation from this checkout')
    parser.add_argument('devices', nargs='*')
    args = parser.parse_args()
    devices = args.devices or ['iphone', 'ipad', 'mac']
    if not set(devices) <= DISPLAYS.keys():
        parser.error('Unknown device')
    files = []
    for device in devices:
        for locale in LANGS:
            images = gallery(locale, device)
            files.extend(images)
            print(locale, device, len(images), 'images verified')
    replace = args.replace_pending.resolve() if args.replace_pending else None
    if replace and (not args.apply or replace not in [f.resolve() for f in files]):
        parser.error('--replace-pending requires --apply and one PNG in the selected galleries')
    if not args.apply:
        raise SystemExit(0)
    if 'vision' in devices and devices != ['vision']:
        parser.error('Run the visionOS gallery separately')
    _, versions = drafts(spatial=devices == ['vision'])
    for device in devices:
        v = versions[{'mac': 'MAC_OS', 'vision': 'VISION_OS'}.get(device, 'IOS')]
        if v['attributes']['versionString'] != VERSION:
            raise ValueError('The version does not match package.json')
        rows = call('appStoreVersions/'+v['id']+'/appStoreVersionLocalizations', {'limit': 50})
        localizations = {row['attributes']['locale']: row['id'] for row in rows}
        if not LANGS.keys() <= localizations.keys():
            raise ValueError('Missing store language for '+device)
        for locale in LANGS:
            upload(locale, device, localizations[locale], replace)
