// The tests call the target's functions directly, before any project has loaded the target:
// they give it the host the core would, under the name the tests' projects give it (importing
// this module is enough).
import { host } from '../../../workflow/tools/targets.ts';
import { setHost } from '../host.ts';

setHost(host(), 'lean');
