import { describe, it, expect } from 'vitest';

import {
    create_string_pool,
    expand_rows,
    expand_run_details,
    find_suite_path_run_starts,
    fit_run_starts_to_budget,
    run_with_concurrency,
} from '@js/run_details.js';

describe('expand_rows', () => {
    const columns = ['run_start', 'name', 'passed', 'run_alias'];

    it('rebuilds the rows with the shared values and the keys in column order', () => {
        const encoded = { c: { run_start: 'r1', run_alias: 'Nightly' }, r: [['Login', 1], ['Logout', 0]] };
        const rows = expand_rows(encoded, columns);
        expect(rows).toEqual([
            { run_start: 'r1', name: 'Login', passed: 1, run_alias: 'Nightly' },
            { run_start: 'r1', name: 'Logout', passed: 0, run_alias: 'Nightly' },
        ]);
        expect(Object.keys(rows[0])).toEqual(columns);
    });

    it('keeps shared values that are null or falsy', () => {
        const rows = expand_rows({ c: { run_start: 'r1', passed: 0, run_alias: null }, r: [['Login']] }, columns);
        expect(rows).toEqual([{ run_start: 'r1', name: 'Login', passed: 0, run_alias: null }]);
    });

    it('returns rows stored as objects unchanged', () => {
        const objects = [{ a: 1 }, { b: 2 }];
        expect(expand_rows({ o: objects }, columns)).toBe(objects);
    });

    it('returns no rows for a dataset the run does not have', () => {
        expect(expand_rows(undefined, columns)).toEqual([]);
    });

    it('lets rows of different runs share one string for repeating names', () => {
        const intern = create_string_pool();
        const first = expand_rows({ c: {}, r: [['r1', ['Lo', 'gin'].join(''), 1, 'a']] }, columns, intern);
        const second = expand_rows({ c: {}, r: [['r2', ['Log', 'in'].join(''), 1, 'b']] }, columns, intern);
        expect(second[0].name).toBe(first[0].name);
    });
});

describe('expand_run_details', () => {
    it('expands every dataset and gives the missing ones an empty list', () => {
        const details = expand_run_details(
            { tests: { c: { run_start: 'r1' }, r: [['Login']] } },
            { tests: ['run_start', 'name'], suites: ['run_start'] },
        );
        expect(details).toEqual({ suites: [], tests: [{ run_start: 'r1', name: 'Login' }], keywords: [], exceptions: [] });
    });

    it('gives empty datasets when a chunk could not be read', () => {
        expect(expand_run_details(null, {})).toEqual({ suites: [], tests: [], keywords: [], exceptions: [] });
    });
});

describe('find_suite_path_run_starts', () => {
    const index = {
        runs: ['r1', 'r2', 'r3'],
        suite_names: ['Web', 'Web.Login', 'Api', 'WebExtra'],
        suite_paths: [[0, 1], [2], [3]],
    };

    it('finds the runs with a suite at or below the path', () => {
        expect(find_suite_path_run_starts(index, 'Web')).toEqual(new Set(['r1']));
        expect(find_suite_path_run_starts(index, 'Web.Login')).toEqual(new Set(['r1']));
        expect(find_suite_path_run_starts(index, 'Api')).toEqual(new Set(['r2']));
        expect(find_suite_path_run_starts(index, 'Missing')).toEqual(new Set());
    });
});

describe('run_with_concurrency', () => {
    it('runs every task, never more than the limit at once', async () => {
        let active = 0;
        let maxActive = 0;
        const done = [];
        await run_with_concurrency([1, 2, 3, 4, 5], 2, async item => {
            active++;
            maxActive = Math.max(maxActive, active);
            await new Promise(resolve => setTimeout(resolve, 1));
            done.push(item);
            active--;
        });
        expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
        expect(maxActive).toBe(2);
    });

    it('resolves at once without items', async () => {
        await expect(run_with_concurrency([], 4, async () => {})).resolves.toBeUndefined();
    });
});

describe('fit_run_starts_to_budget', () => {
    const sizes = { r3: 40, r2: 40, r1: 40 };
    const size_of = runStart => sizes[runStart];

    it('keeps the runs in order up to the first one that no longer fits', () => {
        expect(fit_run_starts_to_budget(['r3', 'r2', 'r1'], size_of, 100)).toEqual(new Set(['r3', 'r2']));
    });

    it('keeps every run when they fit together', () => {
        expect(fit_run_starts_to_budget(['r3', 'r2', 'r1'], size_of, 120)).toEqual(new Set(['r3', 'r2', 'r1']));
    });

    it('always keeps the first run, even when it is bigger than the budget', () => {
        expect(fit_run_starts_to_budget(['r3', 'r2'], size_of, 10)).toEqual(new Set(['r3']));
    });

    it('stops at the first run that does not fit instead of skipping to smaller older ones', () => {
        const mixed = { a: 50, b: 60, c: 1 };
        expect(fit_run_starts_to_budget(['a', 'b', 'c'], runStart => mixed[runStart], 100)).toEqual(new Set(['a']));
    });

    it('counts a run_start that is listed twice once', () => {
        expect(fit_run_starts_to_budget(['r3', 'r3', 'r2'], size_of, 80)).toEqual(new Set(['r3', 'r2']));
    });
});
