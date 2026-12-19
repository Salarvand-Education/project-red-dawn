import { test } from 'node:test';
import { runPollinatorReplay } from '../qa-red-dawn/pollinator-replay.mjs';
test('two habitats: players use real inventory, migration changes coverage and harvest, save resumes and blocks duplication',runPollinatorReplay);
