/** `import 'burstpoint/live'` in a file that only development loads. */
import { start } from './overlay.ts';
if (document.body) start(); else addEventListener('DOMContentLoaded', () => start());
