// The stage is always wider than it is high: on a phone held upright it lies on its side.

import { signal } from '@preact/signals';

export const stage = signal({ w: 0, h: 0, turned: false });

/** One unit of the layout in px, `--u` in the styles: 1 on a phone of 844 × 390. */
export const unit = ({ w, h } = stage.value) => Math.max(0.82, Math.min(1.8, w / 844, h / 390));

/** What the notch and the like take from the left and the right, together, in px. */
export const insets = signal(0);

export function watchStage() {
  let typing = false;
  const measure = () => {
    const [w, h] = [document.documentElement.clientWidth, document.documentElement.clientHeight];
    const now = stage.peek();
    // Some browsers make the page lower for their keyboard. The table stays as it is, or everything would move and a page
    // that is wider than high only now would lie down.
    if (typing && w === (now.turned ? now.h : now.w) && h < (now.turned ? now.w : now.h)) return;
    const turned = h > w && w < 600;
    const next = turned ? { w: h, h: w, turned } : { w, h, turned };
    const old = stage.peek();
    if (old.w !== next.w || old.h !== next.h || old.turned !== turned) stage.value = next;
  };
  const field = (e: Event) => (e.target as Element).tagName === 'INPUT';
  addEventListener('focusin', (e) => field(e) && (typing = true));
  addEventListener('focusout', (e) => field(e) && setTimeout(() => ((typing = document.activeElement?.tagName === 'INPUT'), measure()), 400));
  addEventListener('resize', measure);
  addEventListener('orientationchange', () => setTimeout(measure, 200));
  measure();
}
