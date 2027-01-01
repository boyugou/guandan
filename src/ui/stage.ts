// The stage is always wider than it is high: on a phone held upright it lies on its side.

import { signal } from '@preact/signals';

export const stage = signal({ w: 0, h: 0, turned: false });

export function watchStage() {
  const measure = () => {
    const [w, h] = [document.documentElement.clientWidth, document.documentElement.clientHeight];
    const turned = h > w && w < 600;
    const next = turned ? { w: h, h: w, turned } : { w, h, turned };
    const old = stage.peek();
    if (old.w !== next.w || old.h !== next.h || old.turned !== turned) stage.value = next;
  };
  addEventListener('resize', measure);
  addEventListener('orientationchange', () => setTimeout(measure, 200));
  measure();
}
