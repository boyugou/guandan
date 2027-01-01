// Keep the notices readable from disk. The game never needs to fetch these files.
import project from '../../LICENSE?raw';
import notice from '../../NOTICE?raw';
import sources from '../../THIRD_PARTY_NOTICES.md?raw';
import sourcesEn from '../../THIRD_PARTY_NOTICES.en.md?raw';
import { lang, t } from '../lang';

const licenses = import.meta.glob<string>('../../licenses/*.txt', { query: '?raw', import: 'default', eager: true });
const names: Record<string, string> = {
  'preact': 'Preact · @preact/signals', 'three': 'three.js', 'smiley-sans': 'Smiley Sans', 'oswald': 'Oswald',
};

export function Licenses() {
  const credits = lang.value === 'en' ? sourcesEn : sources;
  return (
    <details class="licenses fine">
      <summary>{t('开源许可与致谢')}</summary>
      <pre>{notice.trim()}</pre>
      <details>
        <summary>{t('作品与来源')}</summary>
        {credits.trim().split(/^## /m).slice(1).map((part) => {
          const [title, ...lines] = part.trim().split('\n');
          // Show the printed addresses as text. A file opened from disk cannot follow repository links.
          const body = lines.join('\n').trim().replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`/g, '').replace(/^- /gm, '• ');
          return <section key={title}><b>{title}</b><pre>{body}</pre></section>;
        })}
      </details>
      <details>
        <summary>Guandan · Apache License 2.0</summary>
        <pre>{project.trim()}</pre>
      </details>
      {Object.entries(licenses).map(([path, text]) => {
        const key = path.split('/').pop()!.slice(0, -4);
        return <details key={path}><summary>{names[key] ?? key}</summary><pre>{text.trim()}</pre></details>;
      })}
    </details>
  );
}
