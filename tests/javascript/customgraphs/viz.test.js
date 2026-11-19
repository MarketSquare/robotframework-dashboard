import { describe, it, expect, vi } from 'vitest';

vi.mock('@js/variables/globals.js', () => ({ inFullscreen: false }));
vi.mock('@js/variables/settings.js', () => ({ settings: { show: { axisTitles: true, dateLabels: true, legends: true } } }));
vi.mock('@js/variables/chartconfig.js', () => import('../mocks/chartconfig.js'));
vi.mock('@js/graph_data/graph_config.js', () => ({ get_graph_config: (type, data) => ({ data, options: { plugins: {}, scales: { x: {}, y: {} } } }) }));

import { build_custom_graph_chart_config, get_custom_graph_view_size, get_custom_graph_x_range } from '@js/customgraphs/viz.js';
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

    it('sizes heatmap cells to the columns in view', () => {
        const { spec, result } = query({ type: 'heatmap', columns: 2 }, { series: { field: 'name' } });
        const config = build_custom_graph_chart_config(spec, result, { start: 0, count: 2 });
        expect(config.options.scales.x.min).toBe(0);
        expect(config.options.scales.x.max).toBe(1);
        const width = config.data.datasets[0].width({ chart: { chartArea: { width: 200 } } });
        expect(width).toBe(98);
    });
});
