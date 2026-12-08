import type { Preset } from 'unocss'
import { presetAnthonyDesign } from '@antfu/design/unocss'
import {
  defineConfig,
  presetIcons,
  presetWind4,
  transformerDirectives,
  transformerVariantGroup,
} from 'unocss'

/**
 * The panel's design layer. It follows the devframe panels (data-inspector,
 * inspect): `@antfu/design` with devframe's sage green, Phosphor icons, DM Sans
 * and DM Mono. The named z layers exist because the preset blocks bare `z-<n>`.
 */
export default defineConfig({
  presets: [
    presetAnthonyDesign({ primary: '#3a6a45' }) as Preset,
    presetWind4(),
    presetIcons({ scale: 1.1 }),
  ],
  transformers: [
    transformerDirectives(),
    transformerVariantGroup(),
  ],
  preflights: [
    { getCSS: () => '*,::before,::after{border-color:#8882}' },
  ],
  shortcuts: {
    'h-nav': 'h-10',
    'z-nav': 'z-[30]',
  },
})
