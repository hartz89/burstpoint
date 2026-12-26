#!/usr/bin/env node
import { main } from '../dist/cli.js';
main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => { console.error(e.message ?? e); process.exitCode = 2; });
