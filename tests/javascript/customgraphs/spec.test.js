import { describe, it, expect, vi } from 'vitest';

vi.mock('@js/variables/globals.js', () => ({ inFullscreen: false }));

import { validate_custom_graph_spec, create_default_custom_graph_spec, sanitize_custom_graph_spec } from '@js/customgraphs/spec.js';
import { run_custom_graph_query } from '@js/customgraphs/engine.js';
import { CUSTOM_GRAPH_PRESETS } from '@js/customgraphs/presets.js';
import { make_dataset } from './dataset.js';

describe('validate_custom_graph_spec', () => {
    it('accepts the default spec unchanged', () => {
        const defaults = create_default_custom_graph_spec('test');
        const { spec, errors } = validate_custom_graph_spec(defaults);
        expect(errors).toEqual([]);
        expect(spec).toEqual(defaults);
    });

    it('drops unknown keys and fills defaults', () => {
        const { spec, errors } = validate_custom_graph_spec({
            source: 'runs', metric: { agg: 'count', evil: 1 }, viz: { type: 'bar' }, onClick: 'alert(1)',
        });
        expect(errors).toEqual([]);
        expect(spec.onClick).toBeUndefined();
        expect(spec.metric).toEqual({ agg: 'count' });
        expect(spec.useGlobalFilters).toBe(true);
        expect(spec.order).toBe('auto');
        expect(spec.limit).toBe(0);
    });

    it('rejects non-objects and unknown sources', () => {
        expect(validate_custom_graph_spec(null).errors).toHaveLength(1);
        expect(validate_custom_graph_spec([]).errors).toHaveLength(1);
        expect(validate_custom_graph_spec({ source: 'nope' }).errors[0]).toContain('not a known source');
    });

    it('reports invalid fields, operators and aggregations', () => {
        const { errors } = validate_custom_graph_spec({
            source: 'exceptions',
            where: [{ field: 'tags', op: 'has', value: 'x' }, { field: 'message', op: 'gt', value: '1' }],
            x: { field: 'status' },
            metric: { agg: 'pass_rate' },
            viz: { type: 'bar' },
        });
        expect(errors).toHaveLength(4);
    });

    it('requires a key for kv filter conditions', () => {
        const { errors } = validate_custom_graph_spec({
            source: 'runs', where: [{ field: 'metadata', op: 'is', value: 'chromium' }], metric: { agg: 'count' }, viz: { type: 'bar' },
        });
        expect(errors[0]).toContain('key to filter on');
    });

    it('requires a field for numeric aggregations and a key for kv groupings', () => {
        expect(validate_custom_graph_spec({ source: 'tests', metric: { agg: 'avg' }, viz: { type: 'bar' } }).errors[0])
            .toContain('choose a field');
        expect(validate_custom_graph_spec({ source: 'runs', x: { field: 'metadata' }, metric: { agg: 'count' }, viz: { type: 'bar' } }).errors[0])
            .toContain('key');
    });

    it('rejects an invalid regex, equal x and series, and a split donut', () => {
        const { errors } = validate_custom_graph_spec({
            source: 'tests',
            where: [{ field: 'name', op: 'matches', value: '(' }],
            x: { field: 'name' }, series: { field: 'name' },
            metric: { agg: 'count' }, viz: { type: 'donut' },
        });
        expect(errors).toHaveLength(3);
    });

    it('requires both an x axis and a split for a heatmap', () => {
        const base = { source: 'tests', metric: { agg: 'count' }, viz: { type: 'heatmap' } };
        expect(validate_custom_graph_spec({ ...base, x: { field: 'run' } }).errors[0]).toContain('heatmap');
        expect(validate_custom_graph_spec({ ...base, x: { field: 'run' }, series: { field: 'name' } }).errors).toEqual([]);
    });

    it('rejects regular expressions that are too long or repeat a repeating group', () => {
        const base = { source: 'tests', metric: { agg: 'count' }, viz: { type: 'bar' } };
        const errors = (value) => validate_custom_graph_spec({ ...base, where: [{ field: 'message', op: 'matches', value }] }).errors;
        expect(errors('^Timeout.*after (\\d+)s')).toEqual([]);
        expect(errors('(a+)+$')[0]).toContain('freeze');
        expect(errors('(\\w*)*')[0]).toContain('freeze');
        expect(errors('x'.repeat(101))[0]).toContain('at most');
    });

    it('rejects repeated groups with alternatives, counted repeats and nested repeats', () => {
        const base = { source: 'tests', metric: { agg: 'count' }, viz: { type: 'bar' } };
        const errors = (value) => validate_custom_graph_spec({ ...base, where: [{ field: 'message', op: 'matches', value }] }).errors;
        for (const pattern of ['(a|a)*$', '(a|aa)+$', '(a+){20}$', '(.*a){12}$', '((a+))+$', '(?:x(a*))+', '(a+){2,}']) {
            expect(errors(pattern)[0], pattern).toContain('freeze');
        }
        // quantifiers inside a group that is not repeated, escaped parentheses and character classes are fine
        for (const pattern of ['(Login|Logout) failed', '^(\\d+)s$', '\\(a+\\)+', '[(a+)]+', '(ab){3}', 'x{2}(y)+']) {
            expect(errors(pattern), pattern).toEqual([]);
        }
    });

    it('only allows count based metrics when runs, suites or keywords are grouped by status', () => {
        const base = { source: 'runs', x: { field: 'run' }, series: { field: 'status' }, viz: { type: 'bar' } };
        for (const agg of ['count', 'pass_count', 'fail_count', 'skip_count']) {
            expect(validate_custom_graph_spec({ ...base, metric: { agg } }).errors).toEqual([]);
        }
        expect(validate_custom_graph_spec({ ...base, metric: { agg: 'pass_rate' } }).errors[0]).toContain('grouped by status');
        expect(validate_custom_graph_spec({ ...base, x: { field: 'status' }, series: null, metric: { agg: 'avg', field: 'elapsed_s' } }).errors[0])
            .toContain('grouped by status');
        // a test has a single status, so every metric still means something
        expect(validate_custom_graph_spec({ ...base, source: 'tests', metric: { agg: 'avg', field: 'elapsed_s' } }).errors).toEqual([]);
    });

    it('only keeps percentages with a split by and values that add up', () => {
        const base = { source: 'tests', x: { field: 'run' }, viz: { type: 'stacked_bar', percent: true } };
        expect(validate_custom_graph_spec({ ...base, series: { field: 'status' }, metric: { agg: 'count' } }).spec.viz.percent).toBe(true);
        expect(validate_custom_graph_spec({ ...base, series: null, metric: { agg: 'count' } }).spec.viz.percent).toBe(false);
        expect(validate_custom_graph_spec({ ...base, series: { field: 'name' }, metric: { agg: 'pass_rate' } }).spec.viz.percent).toBe(false);
    });

    it('keeps columns per view only on chart types with an X axis to scroll', () => {
        const base = { source: 'tests', x: { field: 'run' }, metric: { agg: 'count' } };
        expect(validate_custom_graph_spec({ ...base, viz: { type: 'bar', columns: 10 } }).spec.viz.columns).toBe(10);
        expect(validate_custom_graph_spec({ ...base, viz: { type: 'line', columns: '5' } }).spec.viz.columns).toBe(5);
        expect(validate_custom_graph_spec({ ...base, series: { field: 'name' }, viz: { type: 'heatmap', columns: 5 } }).spec.viz.columns).toBe(5);
        expect(validate_custom_graph_spec({ ...base, viz: { type: 'hbar', columns: 10 } }).spec.viz).not.toHaveProperty('columns');
        expect(validate_custom_graph_spec({ ...base, viz: { type: 'table', columns: 10 } }).spec.viz).not.toHaveProperty('columns');
        expect(validate_custom_graph_spec({ ...base, x: null, viz: { type: 'bar', columns: 10 } }).spec.viz).not.toHaveProperty('columns');
    });

    it('clamps columns per view and leaves the key out when not set', () => {
        const base = { source: 'tests', x: { field: 'run' }, metric: { agg: 'count' } };
        expect(validate_custom_graph_spec({ ...base, viz: { type: 'bar', columns: 1 } }).spec.viz.columns).toBe(2);
        expect(validate_custom_graph_spec({ ...base, viz: { type: 'bar', columns: 9999 } }).spec.viz.columns).toBe(100);
        for (const columns of [0, -3, 'abc', null, undefined]) {
            expect(validate_custom_graph_spec({ ...base, viz: { type: 'bar', columns } }).spec.viz).toEqual({ type: 'bar', percent: false });
        }
    });

    it('keeps invertOrder only when true and there is an X axis', () => {
        const base = { source: 'tests', x: { field: 'run' }, metric: { agg: 'count' }, viz: { type: 'bar' } };
        expect(validate_custom_graph_spec({ ...base, invertOrder: true }).spec.invertOrder).toBe(true);
        expect(validate_custom_graph_spec({ ...base, x: null, invertOrder: true }).spec).not.toHaveProperty('invertOrder');
        for (const invertOrder of [false, 'true', 1, null, undefined]) {
            expect(validate_custom_graph_spec({ ...base, invertOrder }).spec).not.toHaveProperty('invertOrder');
        }
    });

    it('keeps hover details in their fixed order and leaves the key out when empty', () => {
        const validate = (viz, source = 'tests') => validate_custom_graph_spec({ source, x: { field: 'run' }, metric: { agg: 'count' }, viz }).spec.viz;
        expect(validate({ type: 'bar', details: ['failed_tests', 'nope', 'status'] }).details).toEqual(['status', 'failed_tests']);
        expect(validate({ type: 'bar', details: [] })).not.toHaveProperty('details');
        expect(validate({ type: 'bar', details: 'status' })).not.toHaveProperty('details');
        expect(validate({ type: 'table', details: ['runs'] })).not.toHaveProperty('details');
        expect(validate({ type: 'bar', details: ['status', 'runs'] }, 'exceptions').details).toEqual(['runs']);
    });

    it('does not reinterpret a spec of a newer version', () => {
        const { errors } = validate_custom_graph_spec({ v: 2, source: 'runs', metric: { agg: 'count' }, viz: { type: 'bar' } });
        expect(errors[0]).toContain('newer version');
        expect(validate_custom_graph_spec({ v: 1, source: 'runs', metric: { agg: 'count' }, viz: { type: 'bar' } }).errors).toEqual([]);
    });

    it('clamps title, limit and id', () => {
        const { spec } = validate_custom_graph_spec({
            id: '<img src=x>', title: 'x'.repeat(100), limit: 99999, source: 'runs', metric: { agg: 'count' }, viz: { type: 'bar' },
        });
        expect(spec.id).toBe('');
        expect(spec.title).toHaveLength(60);
        expect(spec.limit).toBe(500);
    });
});

describe('sanitize_custom_graph_spec', () => {
    it('repairs a draft after the source changes', () => {
        const draft = {
            ...create_default_custom_graph_spec(),
            source: 'exceptions',
            where: [{ field: 'tags', op: 'has', value: 'x' }, { field: 'message', op: 'contains', value: 'Timeout' }],
            x: { field: 'name' }, series: { field: 'status' },
            metric: { agg: 'avg', field: 'elapsed_s' },
        };
        const spec = sanitize_custom_graph_spec(draft);
        expect(spec.where).toEqual([{ field: 'message', op: 'contains', value: 'Timeout' }]);
        expect(spec.x).toEqual({ field: 'run' });
        expect(spec.series).toBeNull();
        expect(spec.metric).toEqual({ agg: 'avg', field: 'amount' });
        expect(validate_custom_graph_spec(spec).errors).toEqual([]);
    });

    it('resets an operator that does not fit a new field type', () => {
        const spec = sanitize_custom_graph_spec({
            ...create_default_custom_graph_spec(),
            where: [{ field: 'elapsed_s', op: 'contains', value: 'abc' }],
        });
        expect(spec.where).toEqual([{ field: 'elapsed_s', op: 'eq', value: '' }]);
    });

    it('clears the split for donuts and when it equals the x axis', () => {
        const base = create_default_custom_graph_spec();
        expect(sanitize_custom_graph_spec({ ...base, viz: { type: 'donut' } }).series).toBeNull();
        expect(sanitize_custom_graph_spec({ ...base, series: { field: 'run' } }).series).toBeNull();
    });

    it('turns percentages off for chart types without the option', () => {
        const base = { ...create_default_custom_graph_spec(), viz: { type: 'stacked_bar', percent: true } };
        expect(sanitize_custom_graph_spec(base).viz.percent).toBe(true);
        expect(sanitize_custom_graph_spec({ ...base, viz: { type: 'line', percent: true } }).viz.percent).toBe(false);
        expect(validate_custom_graph_spec({ ...base, viz: { type: 'donut', percent: true } }).spec.viz.percent).toBe(false);
    });

    it('falls back to a count when a status split makes the metric meaningless', () => {
        const spec = sanitize_custom_graph_spec({
            ...create_default_custom_graph_spec(), source: 'runs', metric: { agg: 'avg', field: 'elapsed_s' },
        });
        expect(spec.metric).toEqual({ agg: 'count' });
        expect(validate_custom_graph_spec(spec).errors).toEqual([]);
    });

    it('turns percentages off without a split by or for values that do not add up', () => {
        const base = { ...create_default_custom_graph_spec(), viz: { type: 'stacked_bar', percent: true } };
        expect(sanitize_custom_graph_spec({ ...base, series: null }).viz.percent).toBe(false);
        expect(sanitize_custom_graph_spec({ ...base, metric: { agg: 'pass_rate' } }).viz.percent).toBe(false);
    });

    it('drops options that do not belong to the aggregation', () => {
        const spec = sanitize_custom_graph_spec({ ...create_default_custom_graph_spec(), metric: { agg: 'count', field: 'elapsed_s', ignoreSkips: true } });
        expect(spec.metric).toEqual({ agg: 'count' });
    });
});

describe('sanitize_custom_graph_spec columns', () => {
    it('drops columns per view when the chart type or X axis cannot scroll', () => {
        const base = { ...create_default_custom_graph_spec(), viz: { type: 'bar', percent: false, columns: 10 } };
        expect(sanitize_custom_graph_spec(base).viz.columns).toBe(10);
        expect(sanitize_custom_graph_spec({ ...base, viz: { type: 'donut', percent: false, columns: 10 } }).viz).not.toHaveProperty('columns');
        expect(sanitize_custom_graph_spec({ ...base, x: null }).viz).not.toHaveProperty('columns');
        expect(sanitize_custom_graph_spec({ ...base, viz: { type: 'bar', percent: false, columns: 0 } }).viz).not.toHaveProperty('columns');
    });
});

describe('sanitize_custom_graph_spec invertOrder', () => {
    it('drops invertOrder when it is off or there is no X axis', () => {
        const base = { ...create_default_custom_graph_spec(), invertOrder: true };
        expect(sanitize_custom_graph_spec(base).invertOrder).toBe(true);
        expect(sanitize_custom_graph_spec({ ...base, x: null })).not.toHaveProperty('invertOrder');
        expect(sanitize_custom_graph_spec({ ...base, invertOrder: false })).not.toHaveProperty('invertOrder');
    });
});

describe('sanitize_custom_graph_spec details', () => {
    it('drops hover details for a table and the status for exceptions', () => {
        const draft = { ...create_default_custom_graph_spec(), viz: { type: 'table', percent: false, details: ['status'] } };
        expect(sanitize_custom_graph_spec(draft).viz).not.toHaveProperty('details');
        const exceptions = { ...draft, source: 'exceptions', x: { field: 'message' }, series: null, viz: { type: 'bar', details: ['status', 'runs'] } };
        expect(sanitize_custom_graph_spec(exceptions).viz.details).toEqual(['runs']);
    });
});

describe('presets', () => {
    it.each(CUSTOM_GRAPH_PRESETS.map(preset => [preset.key, preset]))('%s is valid and runs', (_, preset) => {
        const { spec, errors } = validate_custom_graph_spec(preset.spec);
        expect(errors).toEqual([]);
        const result = run_custom_graph_query(spec, make_dataset());
        expect(result.series.length).toBeGreaterThan(0);
        expect(result.x.length).toBeGreaterThan(0);
    });

    it('most failed matches a hand count', () => {
        const preset = CUSTOM_GRAPH_PRESETS.find(item => item.key === 'mostFailed');
        const result = run_custom_graph_query(validate_custom_graph_spec(preset.spec).spec, make_dataset());
        expect(result.x.slice(0, 2).sort()).toEqual(['Invalid Login', 'Valid Login']);
        expect(result.series[0].values.slice(0, 2)).toEqual([1, 1]);
    });
});
