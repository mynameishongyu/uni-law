import { defineContentScript } from 'wxt/utils/define-content-script';
import { installCapture } from '@/content/capture';
import { MATCH } from '@/platform';

export default defineContentScript({
  matches: [MATCH],
  world: 'MAIN',
  runAt: 'document_start',
  main: installCapture,
});
