"""Apply the bilingual listing to editable versions only. Run with uv run --with 'pyjwt[crypto]'."""
import json
import os
from pathlib import Path
import re
import time
import sys
from urllib.request import urlopen, Request
from urllib.error import HTTPError
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parents[1]
VERSION = json.loads((ROOT / 'package.json').read_text())['version']
BUNDLE = 'com.boyugou.guandan'
HOME = 'https://boyugou.github.io/guandan/'
LANGS = {'en-US': 'en', 'zh-Hans': 'zh'}


def support_url(locale):
    return HOME + ('en/' if locale == 'en-US' else '') + 'support/'


def call(path, params=None, method='GET', **body):
    import jwt
    now = int(time.time())
    token = jwt.encode(dict(iss=os.environ['ASC_ISSUER_ID'], iat=now, exp=now+300, aud='appstoreconnect-v1'),
                       Path(os.environ['ASC_KEY_PATH']).expanduser().read_bytes(), algorithm='ES256',
                       headers={'kid': os.environ['ASC_KEY_ID']})
    url = 'https://api.appstoreconnect.apple.com/v1/' + path
    if params:
        url += '?' + urlencode(params)
    req = Request(url, method=method, data=json.dumps(body).encode() if body else None,
                  headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token})
    try:
        with urlopen(req, timeout=60) as response:
            return json.loads(response.read() or '{}').get('data')
    except HTTPError as error:
        errors = json.loads(error.read() or '{}').get('errors', [])
        raise RuntimeError(method, path.split('/')[0], error.code,
                           [(e.get('code'), e.get('source'), e.get('title')) for e in errors]) from None


def relation(kind, identifier):
    return dict(data=dict(type=kind, id=identifier))


def save(kind, attrs, existing=None, **links):
    data = dict(type=kind, attributes=attrs)
    if existing:
        data['id'] = existing['id']
        if not links and all(existing['attributes'].get(k) == v for k, v in attrs.items()):
            return existing
    if links:
        data['relationships'] = links
    if existing:
        return call(kind+'/'+existing['id'], method='PATCH', data=data)
    return call(kind, method='POST', data=data)


def drafts(spatial=False):
    app, = call('apps', {'filter[bundleId]': BUNDLE})
    path = 'apps/'+app['id']
    versions = {v['attributes']['platform']: v for v in call(path+'/appStoreVersions', {'limit': 200})
                if v['attributes']['appStoreState'] == 'PREPARE_FOR_SUBMISSION'}
    if spatial:
        return path, {'VISION_OS': versions['VISION_OS']}
    versions.pop('VISION_OS', None)
    if set(versions) != {'IOS', 'MAC_OS'}:
        raise ValueError('Expected editable iOS and macOS versions')
    return path, versions


def localize(parent, kind, locale, attrs):
    collection = kind+'Localizations'
    path = parent['type']+'/'+parent['id']+'/'+collection
    existing = next((i for i in call(path, {'limit': 50}) if i['attributes']['locale'] == locale), None)
    if existing:
        return save(collection, attrs, existing)
    return save(collection, dict(locale=locale, **attrs), **{kind: relation(parent['type'], parent['id'])})


def reviewer(version, notes):
    review = call('appStoreVersions/'+version['id']+'/appStoreReviewDetail')
    fields = ['contactFirstName', 'contactLastName', 'contactPhone', 'contactEmail']
    contact = {k: os.environ['REVIEW_'+k[7:].upper()] for k in fields}
    links = {} if review else dict(appStoreVersion=relation('appStoreVersions', version['id']))
    save('appStoreReviewDetails', dict(notes=notes, demoAccountRequired=False, **contact), review, **links)
    print(version['attributes']['platform'], 'review details saved')


def metadata():
    rows = []
    for locale, lang in LANGS.items():
        text = (ROOT / 'apple/store' / (lang+'.md')).read_text()
        name, subtitle, promo, description, keywords, _ = re.findall(r'```text\n(.*?)\n```', text, re.S)
        if any(size > limit for size, limit in zip(
                [len(name), len(subtitle), len(promo), len(description), len(keywords.encode())],
                [30, 30, 170, 4000, 100])):
            raise ValueError('Over the store limit for '+locale)
        rows.append((locale, lang, name, subtitle, promo, description, keywords))
    notes, = re.findall(r'```text\n(.*?)\n```', (ROOT / 'apple/store/review.md').read_text(), re.S)
    if len(notes.encode()) > 4000:
        raise ValueError('Review notes too long')
    return rows, notes


def listing():
    rows, notes = metadata()
    for key in ('FIRSTNAME', 'LASTNAME', 'PHONE', 'EMAIL'):
        if not os.environ.get('REVIEW_'+key):
            raise ValueError('Missing REVIEW_'+key)
    path, versions = drafts()
    info, = [i for i in call(path+'/appInfos') if i['attributes']['appStoreState'] == 'PREPARE_FOR_SUBMISSION']
    save('appInfos', {}, info, primaryCategory=relation('appCategories', 'GAMES'),
         primarySubcategoryOne=relation('appCategories', 'GAMES_CARD'),
         primarySubcategoryTwo=relation('appCategories', 'GAMES_BOARD'))
    for platform, version in versions.items():
        save('appStoreVersions', dict(versionString=VERSION, copyright='2027 Boyu Gou',
                                     releaseType='MANUAL'), version)
        print(platform, VERSION)
    for locale, lang, name, subtitle, promo, description, keywords in rows:
        policy = HOME+('en/' if lang == 'en' else '')+'privacy/'
        localize(info, 'appInfo', locale, dict(name=name, subtitle=subtitle,
                 privacyPolicyUrl=policy, privacyChoicesUrl=policy+'#choices'))
        for version in versions.values():
            localize(version, 'appStoreVersion', locale, dict(description=description, keywords=keywords,
                     promotionalText=promo, marketingUrl=HOME+('en/' if lang == 'en' else ''), supportUrl=support_url(locale)))
        print(locale, name)
    for version in versions.values():
        reviewer(version, notes)


def vision(apply):
    source = (ROOT / 'apple/store/vision.md').read_text()
    zh, body, keys, en, description, keywords, notes = re.findall(r'```text\n(.*?)\n```', source, re.S)
    if len(notes.encode()) > 4000:
        raise ValueError('Review notes too long')
    rows = [('zh-Hans', zh, body, keys), ('en-US', en, description, keywords)]
    for locale, promo, text, tags in rows:
        if len(promo) > 170 or len(text) > 4000 or len(tags.encode()) > 100:
            raise ValueError('Over the store limit for '+locale)
    if not apply:
        return
    _, versions = drafts(spatial=True)
    version = versions['VISION_OS']
    if version['attributes']['versionString'] != VERSION:
        raise ValueError('Unexpected visionOS version')
    for locale, promo, text, tags in rows:
        localize(version, 'appStoreVersion', locale, dict(description=text, keywords=tags,
                 promotionalText=promo, marketingUrl=HOME+('en/' if locale == 'en-US' else ''), supportUrl=support_url(locale)))
    reviewer(version, notes)


if __name__ == '__main__':
    if sys.argv[1:] == ['--apply']:
        listing()
    elif sys.argv[1:] == ['--vision', '--apply']:
        vision(True)
    elif not sys.argv[1:]:
        vision(False)
        print('Validated', len(metadata()[0]), 'languages and reviewer notes')
    else:
        raise SystemExit('Use [--vision] --apply to update draft listings')
