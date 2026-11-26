// Every row of every vector table, against the unit under test.
import * as Impl from '../index.ts';
import type { Api } from './api.ts';
import { vectorTests } from './vectorsuite.ts';

const impl: Api = Impl;
vectorTests(impl, '');
