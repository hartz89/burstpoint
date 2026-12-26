/** For the command line: measure a page without drawing anything on it. */
import { breaks, containers } from '../breakpoints.ts';
import { scan } from './measure.ts';
Object.assign(window, { __burstpointScan: scan, __burstpointBreaks: breaks, __burstpointContainers: containers });
