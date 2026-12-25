import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

@Component({
  selector: 'app-brand-mark',
  templateUrl: './brand-mark.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'block max-w-full' },
})
export class BrandMark {
  readonly variant = input<'logotype' | 'isotype' | 'responsive'>('logotype');

  protected readonly assetName = computed(() => (this.variant() === 'logotype' ? 'logotype-small' : 'isotype-small'));
}
