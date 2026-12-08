/**
 * The dock imports this module; importing it boots the page script, exactly as
 * a devframe client script is expected to. The state machine itself lives in
 * `page-script.ts` so a test can build one without a channel or a real boot.
 */
export * from './page-script.ts'

import { boot } from './page-script.ts'

if (typeof document !== 'undefined')
  void boot()
