"""Manage only the private owner group. No external invitations or review submissions."""
import argparse
import os

from listing import BUNDLE, HOME, LANGS, call, metadata, relation, save


def internal(app, owner, *, configure=False):
    group_name = 'Owner'
    path = 'apps/' + app + '/betaGroups'
    groups = [g for g in call(path, {'limit': 200}) if g['attributes']['name'] == group_name]
    if not groups:
        if not configure:
            raise ValueError('Missing owner group. Run --setup first')
        group = save('betaGroups', dict(name=group_name, isInternalGroup=True, hasAccessToAllBuilds=True),
                     app=relation('apps', app))
    else:
        group, = groups
    attrs = group['attributes']
    if not attrs['isInternalGroup'] or not attrs['hasAccessToAllBuilds']:
        raise ValueError('Expected automatic internal distribution')
    url = 'betaGroups/' + group['id']
    flags = dict(iosBuildsAvailableForAppleSiliconMac=False, iosBuildsAvailableForAppleVision=False)

    def testers():
        return [t['attributes']['email'].lower() for t in call(url+'/betaTesters', {'limit': 200})]

    members = testers()
    if configure and not members:
        save('betaTesters', dict(email=owner), betaGroups=dict(data=[dict(type='betaGroups', id=group['id'])]))
        members = testers()
    if members != [owner.lower()]:
        raise ValueError('Check the members of the group')
    if configure:
        save('betaGroups', flags, group)
    if not flags.items() <= call(url)['attributes'].items():
        raise ValueError('Unexpected platform availability')
    print('Verified automatic internal distribution to owner')
    return url


def setup(app, owner):
    internal(app, owner, configure=True)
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


def verify(app, platform, number, owner, *, set_notes=False):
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
    path = url+'/betaBuildLocalizations'
    rows = {r['attributes']['locale']: r for r in call(path)}
    if set_notes:
        for locale in LANGS:
            text = instructions(platform, locale)
            if locale in rows:
                save('betaBuildLocalizations', dict(whatsNew=text), rows[locale])
            else:
                save('betaBuildLocalizations', dict(locale=locale, whatsNew=text), build=relation('builds', build['id']))
        rows = {r['attributes']['locale']: r for r in call(path)}
    for locale in LANGS:
        note = (rows.get(locale, {}).get('attributes', {}).get('whatsNew') or '')
        if not note.strip() or (set_notes and note != instructions(platform, locale)):
            raise ValueError('Check testing notes for '+locale)
    print('Verified group membership, testing state and both notes')


def instructions(platform, locale):
    spatial = platform == 'VISION_OS'
    if locale == 'zh-Hans':
        opening = {'IOS': '在 iPhone 或 iPad 上转动屏幕，', 'MAC_OS': '把窗口缩小再放大，',
                   'VISION_OS': '开一局不限时的四人桌，切到经典牌桌，'}[platform]
        turn = ('切回空间牌桌。试试捏合选牌，有多种打法时点「取消」，确认选好的牌还在。'
                if spatial else '试试提示和退出续局。')
        room = '六人桌在窗口里打。' if spatial else ''
        return ('网上邀请已换用专用中转。请双方先更新，由房主重新邀请。选「暂不连接」后仍能单机打牌。'
                '选「只用中转」时不应开启语音。双方选「允许直连」后再试语音。可在个人设置的网上联机里改回「先询问」。'
                '从聊天记录打开「举报玩家」，只预览表单，别填真实玩家信息。确认「屏蔽玩家」在重连后仍有效。\n\n'
                f'{opening}点选手牌两端，看看点数和花色是否完整，选牌是否准确。'
                '把手牌调到「大」，出牌按钮放在左边。几家连续打出三连对时，检查每组第一张的点数和花色。'
                '换到「简洁」牌桌，确认名字和提示没有挡住刚打出的牌。\n\n'
                '观察左右两家摇摆时，手牌会不会遮住眼睛或眼镜。'
                f'按住「下一副」再松开，确认只发一次牌。{turn}'
                '收到贡牌后切换两种理牌方式，确认 28 张都在，还贡后剩 27 张。\n\n'
                f'{room}开六人桌，请好友在同一 Wi-Fi 下扫码入座。选中一位好友，点「移出房间」，确认只空出那一座，没有发牌。'
                '把「出过的牌」设为「只看上一轮」。翻看上一轮时，下一轮有人领出，牌谱应留在原处。\n\n'
                '桌上有牌时，请两人接连发长消息。点上方的预览看两句原文，再确认选中的牌还在。'
                '试试断线重连、屏蔽消息和关闭打字聊天。'
                '打字时确认键盘不挡输入框，也不会误出牌。网上开房时，应用可以收听浏览器玩家的语音，'
                '点麦克风应显示说明，不应请求录音权限。')
    opening = {'IOS': 'Rotate the iPhone or iPad.', 'MAC_OS': 'Resize the window.',
               'VISION_OS': 'Start an untimed game for four and switch to Classic table.'}[platform]
    turn = ('Switch back to Spatial table. Try pinch selection. When a hand has multiple readings, '
            'check that Cancel keeps the cards selected. ' if spatial else 'Try hints and resuming after quitting. ')
    room = 'Six-player games stay in the window. ' if spatial else ''
    return ('Online rooms now use a dedicated relay. Update both devices and send a fresh invitation. Stay offline should leave solo play available. '
            'Check that Relay only keeps voice off. Try voice after both players choose Allow direct. Reset Online play to Ask first in My settings. '
            'Open Report a player from Chat history. Preview the form with fictional text only. Check that Block players still works after reconnecting.\n\n'
            f'{opening} Select both ends of your hand. Check that each rank and suit is visible and the right card lifts. '
            'Choose Larger cards and put the play buttons on the left. When several players play three consecutive pairs, '
            'check the first rank and suit in each row. Switch to Simple and check that names and hints leave the latest play visible.\n\n'
            'Check that the side players’ cards stay clear of their eyes and glasses as they lean in. '
            f'Hold Next round, then release. Check that the game deals exactly once. {turn}'
            'After receiving tribute, switch between rank and combo order. Check for 28 cards before returning one and 27 afterward.\n\n'
            f'{room}Choose 6 players. Have friends scan the code on the same Wi-Fi. Select a guest and tap Remove. '
            'Only that seat should empty and no cards should be dealt. '
            'Set Played cards to Last trick. Keep it open as the next player leads. The trick you are reading should stay in view.\n\n'
            'With cards on the table, have two people send long messages. Tap the preview to read both and check that your selection stays put. '
            'Try reconnecting, silencing a player and turning off typed chat. '
            'Check that typing keeps the input visible and never plays a card. In a web room, listen to a browser guest. '
            'Tapping the microphone in the app should explain listen-only mode without asking for recording permission.')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    action = parser.add_mutually_exclusive_group(required=True)
    action.add_argument('--setup', action='store_true')
    action.add_argument('--verify', nargs=2, metavar=('PLATFORM', 'NUMBER'), help='Read-only delivery check')
    action.add_argument('--set-notes', nargs=2, metavar=('PLATFORM', 'NUMBER'), help='Write both notes, then verify')
    args = parser.parse_args()
    owner = os.environ['REVIEW_EMAIL']
    app, = call('apps', {'filter[bundleId]': BUNDLE})
    if args.setup:
        setup(app['id'], owner)
    else:
        verify(app['id'], *(args.verify or args.set_notes), owner, set_notes=bool(args.set_notes))
