// Phrases to choose from, and sentences that people type. Those are shown as plain text and nothing else, and kept nowhere.

import { each, t } from '../lang';

/** Characters in one message. */
export const LONGEST = 60;
/** Numbers below this are faces, the phrases come after them. */
export const FIRST = 8;
/**
 * Spoken as well, word for word: PHRASES in art/voices.py. Over the line goes only the number, so an entry never gets
 * another meaning and none is taken out: what nobody can choose any more still comes from older pages.
 */
export const PHRASES = each(() => [
  t('来来来，坐下打一局'), t('快点呀，茶都凉了'), t('这牌打得漂亮！'), t('你先走，我来挡着'), t('这把可就靠你了'), t('哎，别拆我的台呀'), t('手气真好呀'), t('哎呀，出错了！'), t('等我想想'), t('炸得好！'), t('再来一局，不许走'), t('承让，承让'),
  t('快点出牌呀！'), t('我都等睡着了'), t('别催，马上就出'), t('又炸？家里有矿啊'), t('手下留情啊'), t('这手气，借我点'), t('谢啦，好搭档！'), t('怪我，怪我'), t('听得见我说话吗？'), t('今天手气真背'), t('等我一下，马上回来'), t('先走啦，下次再约'),
  t('我这牌烂到家了'), t('完了，一个炸都没有'), t('我躺平了，你们打'), t('这把等我 carry'), t('你敢出，我就敢炸'), t('稳稳拿捏'), t('哎哟，你骗我！'), t('逗逗你的呀'), t('就这？'), t('carry 不动了'), t('没事，问题不大'),
]);
/** So many a page knows that does not say how many. */
export const OLD_PHRASES = 12;
/** So many messages in so many ms, and a pause after each. */
export const RATE = { many: 5, within: 15_000, pause: 900 };

/** One line of ordinary characters: nothing invisible, nothing that turns the direction of writing, no towers of accents. */
export function cleanWords(text: string): string {
  const line = text
    .replace(/[\p{Cc}\p{Z}]+/gu, ' ')
    .replace(/[\p{Cf}\p{Co}\p{Cs}\u115f\u1160\u2800\u3164\uffa0]/gu, '')
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .trim();
  return [...line].slice(0, LONGEST).join('').trim();
}

/** Whether somebody may speak now, given when they spoke lately. Keeps the list short. */
export function maySpeak(times: number[], now: number): boolean {
  while (times.length && now - times[0] > RATE.within) times.shift();
  if (times.length >= RATE.many || now - (times.at(-1) ?? -Infinity) < RATE.pause) return false;
  times.push(now);
  return true;
}

/** By this others tell a person apart, whatever they call themselves. It does not lead back to the key. */
export function badge(key: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
