import { describe, it, expect, vi } from 'vitest';

vi.mock('@js/variables/globals.js', () => ({ inFullscreen: false }));
vi.mock('@js/variables/settings.js', () => ({ settings: { show: { axisTitles: true, dateLabels: true, legends: true } } }));
vi.mock('@js/variables/chartconfig.js', () => import('../mocks/chartconfig.js'));
vi.mock('@js/graph_data/graph_config.js', () => ({ get_graph_config: (type, data) => ({ data, options: { plugins: {}, scales: { x: {}, y: {} } } }) }));

import { build_custom_graph_chart_config, get_custom_graph_view_size, get_custom_graph_x_range, get_custom_graph_clicked_value, get_custom_graph_column_value, get_custom_graph_tooltip_content, get_custom_graph_run_tooltip_content } from '@js/customgraphs/viz.js';
import { run_custom_graph_query } from '@js/customgraphs/engine.js';
import { validate_custom_graph_spec } from '@js/customgraphs/spec.js';
import { make_dataset } from './dataset.js';

describe('heatmap', () => {
    it('gives runs with the same label their own column', () => {
        const { spec } = validate_custom_graph_spec({
            source: 'tests', x: { field: 'run' }, series: { field: 'name' }, metric: { agg: 'count' }, viz: { type: 'heatmap' },
        });
        // the first two runs are both called "Nightly"
        const result = run_custom_graph_query(spec, make_dataset(), { runLabel: run => run.name });
        expect(result.xLabels).toEqual(['Nightly', 'Nightly', 'Release']);
        const config = build_custom_graph_chart_config(spec, result);
        const columns = config.options.scales.x.labels;
        expect(new Set(columns).size).toBe(3);
        expect(new Set(config.data.datasets[0].data.map(cell => `${cell.x}|${cell.y}`)).size).toBe(9);
        const tick = config.options.scales.x.ticks.callback;
        expect(columns.map((_, index) => tick.call({ getLabelForValue: (value) => columns[value] }, index)))
            .toEqual(['Nightly', 'Nightly', 'Release']);
    });
});

describe('column scrolling', () => {
    const query = (viz, extra = {}) => {
        const { spec } = validate_custom_graph_spec({ source: 'tests', x: { field: 'run' }, metric: { agg: 'count' }, viz, ...extra });
        return { spec, result: run_custom_graph_query(spec, make_dataset(), { runLabel: run => run.name }) };
    };

    it('only scrolls when there are more columns than fit in a view', () => {
        expect(get_custom_graph_view_size(...Object.values(query({ type: 'bar', columns: 2 })))).toBe(2);
        expect(get_custom_graph_view_size(...Object.values(query({ type: 'bar', columns: 3 })))).toBe(0);
        expect(get_custom_graph_view_size(...Object.values(query({ type: 'bar' })))).toBe(0);
    });

    it('limits a category axis to the columns in view', () => {
        const { spec, result } = query({ type: 'bar', columns: 2 });
        const config = build_custom_graph_chart_config(spec, result, { start: 1, count: 2 });
        expect(config.options.scales.x.min).toBe(1);
        expect(config.options.scales.x.max).toBe(2);
        expect(config.data.labels.every(label => typeof label === 'string')).toBe(true);
        expect(build_custom_graph_chart_config(spec, result).options.scales.x).not.toHaveProperty('min');
    });

    it('limits the time axis of a line graph over runs to the run starts in view', () => {
        const { spec, result } = query({ type: 'line', columns: 2 });
        expect(get_custom_graph_x_range(spec, result, 0, 2)).toEqual({ min: '2026-08-01 10:00:00', max: '2026-08-02 10:00:00' });
        // the last run start has a timezone suffix, stripped like the data points
        expect(get_custom_graph_x_range(spec, result, 1, 2).max).toBe('2026-08-10 10:00:00');
    });

    it('reverses the time axis of an inverted line graph over runs and keeps min before max', () => {
        const { spec, result } = query({ type: 'line', columns: 2 }, { invertOrder: true });
        expect(build_custom_graph_chart_config(spec, result).options.scales.x.reverse).toBe(true);
        expect(get_custom_graph_x_range(spec, result, 0, 2)).toEqual({ min: '2026-08-02 10:00:00', max: '2026-08-10 10:00:00' });
        const plain = query({ type: 'line' });
        expect(build_custom_graph_chart_config(plain.spec, plain.result).options.scales.x).not.toHaveProperty('reverse');
    });

    it('sizes heatmap cells to the columns in view', () => {
        const { spec, result } = query({ type: 'heatmap', columns: 2 }, { series: { field: 'name' } });
        const config = build_custom_graph_chart_config(spec, result, { start: 0, count: 2 });
        expect(config.options.scales.x.min).toBe(0);
        expect(config.options.scales.x.max).toBe(1);
        const width = config.data.datasets[0].width({ chart: { chartArea: { width: 200 } } });
        expect(width).toBe(98);
    });
});

describe('clicked values', () => {
    const query = (raw) => {
        const { spec } = validate_custom_graph_spec({ source: 'tests', metric: { agg: 'count' }, ...raw });
        return { spec, result: run_custom_graph_query(spec, make_dataset(), { runLabel: run => run.name }) };
    };
    const [first, second] = make_dataset().runs.map(run => run.run_start);

    it('finds the runs of a bar by its dataset and column', () => {
        const { spec, result } = query({ x: { field: 'run' }, series: { field: 'status' }, viz: { type: 'stacked_bar' } });
        expect(get_custom_graph_clicked_value(spec, result, { datasetIndex: 1, index: 1 }))
            .toEqual({ name: 'Failed · Nightly', runs: [{ runStart: second, id: 's1-s1-t1' }], value: 1, details: null });
    });

    it('finds the runs of a heatmap cell by its keys', () => {
        const { spec, result } = query({ x: { field: 'project_version' }, series: { field: 'name' }, viz: { type: 'heatmap' } });
        const clicked = { datasetIndex: 0, index: 0, element: { $context: { raw: { x: '1.0', y: 'Valid Login' } } } };
        expect(get_custom_graph_clicked_value(spec, result, clicked)).toEqual({
            name: 'Valid Login · 1.0',
            runs: [{ runStart: first, id: 's1-s1-t1' }, { runStart: second, id: 's1-s1-t1' }],
            value: 2,
            details: null,
        });
    });

    it('merges the series of a donut slice', () => {
        const { spec, result } = query({ x: { field: 'project_version' }, viz: { type: 'donut' } });
        expect(get_custom_graph_clicked_value(spec, result, { datasetIndex: 0, index: 0 }))
            .toEqual({ name: '1.0', runs: [{ runStart: first, id: '' }, { runStart: second, id: '' }], value: 6, details: null });
    });

    it('returns null when nothing was hit', () => {
        const { spec, result } = query({ x: { field: 'run' }, viz: { type: 'bar' } });
        expect(get_custom_graph_clicked_value(spec, result, undefined)).toBeNull();
        expect(get_custom_graph_clicked_value(spec, result, { datasetIndex: 0, index: 9 })).toBeNull();
    });

    it('gives the column of a single series graph its value', () => {
        const { spec, result } = query({ x: { field: 'project_version' }, viz: { type: 'bar' } });
        expect(get_custom_graph_column_value(spec, result, 0)).toEqual(get_custom_graph_clicked_value(spec, result, { datasetIndex: 0, index: 0 }));
    });

    it('merges the runs of every series of a column', () => {
        const { spec, result } = query({ x: { field: 'run' }, series: { field: 'status' }, viz: { type: 'stacked_bar' } });
        expect(get_custom_graph_column_value(spec, result, 1)).toEqual({ name: 'Nightly', runs: [{ runStart: second, id: '' }], details: null });
    });

    it('merges the rows of a heatmap column', () => {
        const { spec, result } = query({ x: { field: 'project_version' }, series: { field: 'name' }, viz: { type: 'heatmap' } });
        expect(get_custom_graph_column_value(spec, result, 0).runs.map(run => run.runStart)).toEqual([first, second]);
    });

    it('returns null for a column that does not exist', () => {
        const { spec, result } = query({ x: { field: 'run' }, viz: { type: 'bar' } });
        expect(get_custom_graph_column_value(spec, result, 9)).toBeNull();
        expect(get_custom_graph_column_value(spec, result, -1)).toBeNull();
    });
});

describe('hover details tooltip', () => {
    const query = (raw) => {
        const { spec } = validate_custom_graph_spec({ metric: { agg: 'count' }, ...raw });
        return { spec, result: run_custom_graph_query(spec, make_dataset(), { runLabel: run => run.name }) };
    };

    it('shows the value, the status and counts, and the lists of a hovered bar', () => {
        const { spec, result } = query({
            source: 'runs', x: { field: 'project_version' }, viz: { type: 'bar', details: ['status', 'runs', 'failed_tests'] },
        });
        const value = get_custom_graph_clicked_value(spec, result, { datasetIndex: 0, index: 0 });
        expect(get_custom_graph_tooltip_content(spec, result, value)).toEqual({
            title: '1.0',
            lines: ['Count: 2', 'Status: Failed', 'Tests: 4 passed, 1 failed, 1 skipped', 'Runs: 2'],
            sections: [
                { label: 'Runs', items: ['Nightly (2026-08-01 10:00:00): Passed', 'Nightly (2026-08-02 10:00:00): Failed'] },
                { label: 'Failed tests and messages', items: ['Valid Login: AssertionError'] },
            ],
        });
    });

    it('shows only the value without hover details', () => {
        const { spec, result } = query({ source: 'runs', x: { field: 'project_version' }, viz: { type: 'bar' } });
        const value = get_custom_graph_clicked_value(spec, result, { datasetIndex: 0, index: 0 });
        expect(get_custom_graph_tooltip_content(spec, result, value)).toEqual({ title: '1.0', lines: ['Count: 2'], sections: [] });
    });

    it('shows the tooltip of one run of a value for the run picker', () => {
        const { spec, result } = query({
            source: 'runs', x: { field: 'project_version' }, viz: { type: 'bar', details: ['status', 'runs', 'failed_tests'] },
        });
        const value = get_custom_graph_clicked_value(spec, result, { datasetIndex: 0, index: 0 });
        const second = make_dataset().runs[1].run_start;
        expect(get_custom_graph_run_tooltip_content(spec, result, value, second, 'Nightly')).toEqual({
            title: '1.0 · Nightly',
            lines: ['Count: 1', 'Status: Failed', 'Tests: 1 passed, 1 failed, 1 skipped'],
            sections: [{ label: 'Failed tests and messages', items: ['Valid Login: AssertionError'] }],
        });
        expect(get_custom_graph_run_tooltip_content(spec, result, value, 'unknown', 'x')).toBeNull();
    });

    it('names keyword counts as keyword runs', () => {
        const { spec, result } = query({ source: 'keywords', x: { field: 'name' }, viz: { type: 'bar', details: ['status'] } });
        const value = get_custom_graph_clicked_value(spec, result, { datasetIndex: 0, index: 0 });
        expect(get_custom_graph_tooltip_content(spec, result, value).lines).toContain('Keyword runs: 30 passed, 0 failed, 0 skipped');
    });
});
