"""Manage only the private owner group. No external invitations or review submissions."""
import argparse
import os

from listing import BUNDLE, HOME, LANGS, call, metadata, relation, save


def internal(app, owner):
    group_name = 'Owner'
    path = 'apps/' + app + '/betaGroups'
    groups = [g for g in call(path, {'limit': 200}) if g['attributes']['name'] == group_name]
    if not groups:
        group = save('betaGroups', dict(name=group_name, isInternalGroup=True, hasAccessToAllBuilds=True),
                     app=relation('apps', app))
    else:
        group, = groups
    attrs = group['attributes']
    if not attrs['isInternalGroup'] or not attrs['hasAccessToAllBuilds']:
        raise ValueError('Expected automatic internal distribution')
    url = 'betaGroups/' + group['id']
    flags = dict(iosBuildsAvailableForAppleSiliconMac=False, iosBuildsAvailableForAppleVision=False)
    save('betaGroups', flags, group)
    if not flags.items() <= call(url)['attributes'].items():
        raise ValueError('Unexpected platform availability')
    def testers():
        return [t['attributes']['email'].lower() for t in call(url+'/betaTesters', {'limit': 200})]
    if not testers():
        save('betaTesters', dict(email=owner), betaGroups=dict(data=[dict(type='betaGroups', id=group['id'])]))
    if testers() != [owner.lower()]:
        raise ValueError('Check the members of the group')
    print('Verified automatic internal distribution to owner')
    return url


def setup(app, owner):
    internal(app, owner)
    for locale, lang, _, _, _, body, _ in metadata()[0]:
        page = HOME + ('en/' if lang == 'en' else '')
        rows = call('apps/'+app+'/betaAppLocalizations')
        existing = next((r for r in rows if r['attributes']['locale'] == locale), None)
        attrs = dict(description=body, feedbackEmail=owner, privacyPolicyUrl=page+'privacy/', marketingUrl=page)
        if existing:
            save('betaAppLocalizations', attrs, existing)
        else:
            save('betaAppLocalizations', dict(locale=locale, **attrs), app=relation('apps', app))
        print(locale, 'beta description saved')


def verify(app, platform, number, owner):
    group = internal(app, owner)
    builds = call('builds', {'filter[app]': app, 'filter[preReleaseVersion.platform]': platform,
                             'filter[version]': number})
    build, = builds
    url = 'builds/'+build['id']
    state = call(url+'/buildBetaDetail')['attributes']['internalBuildState']
    print(platform, number, build['attributes']['processingState'], state)
    if build['attributes']['processingState'] != 'VALID' or state != 'IN_BETA_TESTING':
        raise ValueError('Not yet testing')
    if not any(b['id'] == build['id'] for b in call(group+'/builds', {'limit': 200})):
        raise ValueError('Not in the owner group')
    for locale in LANGS:
        text = ('请试试单机出牌、提示和中途退出后续局。也可以在同一 Wi-Fi 下开房间，让朋友扫码加入，测试断线重连。'
                if locale == 'zh-Hans' else
                'Try a solo round, request a hint and resume after quitting. Host a Wi-Fi room, join from a second browser and test reconnecting.')
        if platform == 'VISION_OS':
            text = ('用不限时规则开局，试试捏合选牌、提示、出牌和切换经典牌桌。请留意手牌是否清晰，按钮能否准确选中。'
                    if locale == 'zh-Hans' else
                    'Start an untimed game. Pinch to select, try Hint and Play, then switch to Classic table and back. Check readability and target accuracy.')
        rows = call(url+'/betaBuildLocalizations')
        row = next((r for r in rows if r['attributes']['locale'] == locale), None)
        if row:
            save('betaBuildLocalizations', dict(whatsNew=text), row)
        else:
            save('betaBuildLocalizations', dict(locale=locale, whatsNew=text), build=relation('builds', build['id']))
        if not any(r['attributes']['locale'] == locale and r['attributes']['whatsNew'] == text
                   for r in call(url+'/betaBuildLocalizations')):
            raise ValueError('Test note was not saved')
    print('Verified group membership, testing state and both notes')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--setup', action='store_true')
    action.add_argument('--verify', nargs=2, metavar=('PLATFORM', 'NUMBER'))
    args = parser.parse_args()
    owner = os.environ['REVIEW_EMAIL']
    app, = call('apps', {'filter[bundleId]': BUNDLE})
    if args.setup:
        setup(app['id'], owner)
    else:
        verify(app['id'], *args.verify, owner)
