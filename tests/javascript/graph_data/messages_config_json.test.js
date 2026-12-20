import { describe, it, expect, vi } from 'vitest';

// message_config is module state, so the .json rules (issue #401) get their own file
vi.mock('@js/variables/settings.js', () => ({
    settings: { show: { aliases: 'run_start' }, switch: { testRerunView: 'reruns' } },
    get_run_label: (item) => item.run_start,
}));
vi.mock('@js/variables/globals.js', () => ({
    inFullscreen: false,
    inFullscreenGraph: '',
}));
vi.mock('@js/variables/chartconfig.js', () => ({
    failedConfig: { backgroundColor: 'rgba(206, 62, 1, 0.7)', borderColor: '#ce3e01' },
    skippedConfig: { backgroundColor: 'rgba(254, 216, 79, 0.7)', borderColor: '#fed84f' },
    rerunBorderColor: '#36a2eb',
    rerunBorderWidth: 3,
}));
vi.mock('@js/variables/data.js', () => ({
    message_config: [
        { label: 'Infrastructure down', regex: 'Failed to connect to .+ within' },
        { label: 'Infrastructure down', message: 'Connection refused to ${host}' },
        { label: 'Element not found', regex: 'Failed to locate web element' },
        { label: 'Login timeout', message: 'Timeout *', regex: 'login' },
        { label: 'Broken rule', regex: '(unclosed' },
        { label: 'Any other failure', regex: 'Failed' },
    ],
}));
vi.mock('@js/graph_data/helpers.js', async () => ({
    ...(await vi.importActual('@js/graph_data/helpers.js')),
    convert_timeline_data: (datasets) => datasets,
}));
vi.mock('@js/common.js', () => ({
    strip_tz_suffix: (s) => s.replace(/[+-]\d{2}:\d{2}$/, ''),
    add_alert: vi.fn(),
}));

import { get_messages_data } from '@js/graph_data/messages.js';

function make_test(run_start, message, name = 'Test') {
    return { name, full_name: `Suite.${name}`, run_start, run_alias: run_start, passed: 0, failed: 1, skipped: 0, elapsed_s: 1, message, attempts: '' };
}

const data = [
    make_test('2025-01-15 10:00:00', 'Failed to connect to 10.0.0.0 within 10mins', 'Api'),
    make_test('2025-01-15 10:00:00', 'Connection refused to db.local', 'Db'),
    make_test('2025-01-16 10:00:00', 'Failed to connect to 10.0.0.1 within 5mins', 'Api'),
    make_test('2025-01-16 10:00:00', 'Failed to locate web element id:cart within 2 mins', 'Cart'),
    make_test('2025-01-17 10:00:00', 'Failed to open the report', 'Report'),
    make_test('2025-01-17 10:00:00', 'Timeout 30s waiting for login page', 'Login'),
    make_test('2025-01-17 10:00:00', 'Timeout 30s waiting for search page', 'Search'),
];

describe('get_messages_data with .json message config rules', () => {
    it('counts the messages of every rule under its label, a regex matching anywhere in the message', () => {
        const [graphData] = get_messages_data('test', 'bar', data);
        // Infrastructure down: three different messages over two runs, counted once per run
        expect(graphData.labels).toEqual([
            'Infrastructure down',
            'Timeout 30s waiting for search page',
            'Element not found',
            'Login timeout',
            'Any other failure',
        ]);
        expect(graphData.datasets[0].data).toEqual([2, 1, 1, 1, 1]);
    });

    it('gives a message the label of the first rule it matches', () => {
        const [, , , messageTests] = get_messages_data('test', 'bar', data);
        // "Failed to connect ..." also matches the "Failed" rule at the end, the first rule wins
        expect(messageTests['Infrastructure down'].map(test => test.name)).toEqual(['Api', 'Db']);
        expect(messageTests['Any other failure'].map(test => test.name)).toEqual(['Report']);
    });

    it('needs both the message template and the regex to match when a rule has both', () => {
        const [, , , messageTests] = get_messages_data('test', 'bar', data);
        expect(messageTests['Login timeout'].map(test => test.name)).toEqual(['Login']);
        // the search timeout matches the template but not the regex, so it keeps its own message
        expect(messageTests['Timeout 30s waiting for search page'].map(test => test.name)).toEqual(['Search']);
    });

    it('puts every message in the timeline row of the same label as in the bar graph', () => {
        const [graphData, , pointMeta] = get_messages_data('test', 'timeline', data);
        const cells = graphData.datasets.map(dataset => `${dataset.label}@${dataset.data[0].x[0]}`);
        expect(cells).toEqual([
            'Infrastructure down@0',
            'Infrastructure down@1',
            'Element not found@1',
            'Timeout 30s waiting for search page@2',
            'Login timeout@2',
            'Any other failure@2',
        ]);
        // the tooltip still shows the real message of the test
        expect(pointMeta['Infrastructure down::1'].message).toBe('Failed to connect to 10.0.0.1 within 5mins');
    });

    it('skips a rule with an invalid regex and says so once', async () => {
        // the rules are built once per page load: start from a fresh module
        vi.resetModules();
        const messages = await import('@js/graph_data/messages.js');
        const common = await import('@js/common.js');
        messages.get_messages_data('test', 'bar', data);
        messages.get_messages_data('test', 'timeline', data);
        expect(common.add_alert).toHaveBeenCalledTimes(1);
        const [message, category] = common.add_alert.mock.calls[0];
        expect(category).toBe('warning');
        expect(message).toContain('invalid regex');
        expect(message).toContain('Broken rule');
    });
});
