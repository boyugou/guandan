// Long texts are files of their own, so that nobody waits for them before the first page. They are kept with the game.
import type { ComponentChildren } from 'preact';
import { useSignal } from '@preact/signals';
import { useEffect } from 'preact/hooks';
import { t } from '../lang';
import { Button } from './kit';

/** Shows what `get` brings. Give it a `key` if that may change. */
export function Later<T>({ get, show }: { get: () => Promise<T>; show: (what: T) => ComponentChildren }) {
  const got = useSignal<{ what: T } | null>(null);
  const failed = useSignal(false);
  const load = () => {
    failed.value = false;
    get().then((what) => void (got.value = { what }), () => void (failed.value = true));
  };
  useEffect(load, []);
  return <>{got.value ? show(got.value.what) : failed.value && <><p role="alert">{t('下载没有完成。请检查网络，然后重试。')}</p><Button onClick={load}>{t('重试')}</Button></>}</>;
}
