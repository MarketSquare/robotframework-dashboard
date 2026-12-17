import { describe, it, expect, vi } from 'vitest';

vi.mock('@js/variables/data.js', () => ({ runDetailsIndex: { runs: [], suite_names: [], suite_paths: [] } }));
vi.mock('@js/variables/globals.js', () => ({ filteredSuites: [], filteredTests: [] }));
vi.mock('@js/filter/availability.js', () => ({ schedule_filter_option_availability_refresh: () => {} }));

import { apply_suite_path_run_filter } from '@js/filter/suite_path.js';

const runs = [{ run_start: 'r1' }, { run_start: 'r2' }];

// the index run_details.py writes: the suite names once, per run the ids of its suites
function index_of(suitesByRun) {
    const names = [...new Set(Object.values(suitesByRun).flat())];
    return {
        runs: Object.keys(suitesByRun),
        suite_names: names,
        suite_paths: Object.values(suitesByRun).map(list => list.map(name => names.indexOf(name))),
    };
}

describe('apply_suite_path_run_filter', () => {
    it('keeps the runs with a suite on the path, for every path and index it is given', () => {
        const index = index_of({ r1: ['Web.Cart'], r2: ['Web.Login'] });
        expect(apply_suite_path_run_filter(runs, 'Web.Cart', index)).toEqual([runs[0]]);
        expect(apply_suite_path_run_filter(runs, 'Web.Cart', index)).toEqual([runs[0]]);
        expect(apply_suite_path_run_filter(runs, 'Web.Login', index)).toEqual([runs[1]]);
        expect(apply_suite_path_run_filter(runs, 'Web.Login', index_of({ r1: ['Web.Login.Form'] }))).toEqual([runs[0]]);
        expect(apply_suite_path_run_filter(runs, 'All', index)).toBe(runs);
    });

    it('does not match a suite that only shares the start of its name', () => {
        expect(apply_suite_path_run_filter(runs, 'Web.Log', index_of({ r1: ['Web.Login'] }))).toEqual([]);
    });

    it('matches transformed runs on their stored run_start', () => {
        const shown = [{ run_start: '2026-01-01 10:00:00', raw_run_start: 'r1' }, { run_start: '2026-01-02 10:00:00', raw_run_start: 'r2' }];
        expect(apply_suite_path_run_filter(shown, 'Web', index_of({ r1: ['Web'], r2: ['Api'] }))).toEqual([shown[0]]);
    });
});
