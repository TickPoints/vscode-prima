import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { formatText } from '../../formatter';
import { resolvePrima } from '../../checker';

/** Write an executable stand-in for `prima` and return its path. */
function fakePrima(script: string): string {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'prima-fmt-fake-'));
    const file = path.join(dir, 'prima');
    fs.writeFileSync(file, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
    return file;
}

/** One NDJSON line as emitted by `prima --json`. */
function ndjson(value: Record<string, unknown>): string {
    return JSON.stringify(value);
}

suite('Prima formatter', () => {
    test('returns the formatter stdout verbatim', async () => {
        const fake = fakePrima('sed "s/  */ /g" "$3"');
        const result = await formatText('let  x =  1;\n', fake);

        assert.strictEqual(result.error, undefined);
        assert.strictEqual(result.formatted, 'let x = 1;\n');
    });

    test('reports a parse failure and keeps the document unchanged', async () => {
        const diagnostic = ndjson({
            code: 'E0010',
            help: null,
            message: 'expected expression, found `;`',
            notes: [],
            severity: 'error',
            spans: [],
        });
        const fake = fakePrima(`printf '%s\\n' '${diagnostic}' >&2\nexit 1`);
        const result = await formatText('let x = ;\n', fake);

        assert.strictEqual(result.formatted, undefined);
        assert.match(result.error ?? '', /expected expression/);
    });

    test('reports a missing executable without throwing', async () => {
        const result = await formatText('let x = 1;\n', '/nonexistent/prima-does-not-exist');

        assert.strictEqual(result.formatted, undefined);
        assert.match(result.error ?? '', /not found/);
    });

    test('refuses an empty success instead of wiping the document', async () => {
        const fake = fakePrima('exit 0');
        const result = await formatText('let x = 1;\n', fake);

        assert.strictEqual(result.formatted, undefined);
        assert.match(result.error ?? '', /no output/i);
    });

    test('reports a killed invocation and leaves the document unchanged', async function () {
        this.timeout(10000);
        const fake = fakePrima('sleep 30');
        const result = await formatText('let x = 1;\n', fake, { timeoutMs: 300 });

        assert.strictEqual(result.formatted, undefined);
        assert.match(result.error ?? '', /timed out/i);
    });

    test('tells the user to upgrade a toolchain without fmt', async () => {
        const fake = fakePrima(`printf 'error: unrecognized subcommand fmt\\n\\nUsage: prima <COMMAND>\\n' >&2\nexit 2`);
        const result = await formatText('let x = 1;\n', fake);

        assert.strictEqual(result.formatted, undefined);
        assert.match(result.error ?? '', /does not support `fmt`/);
    });

    test('formats with a live toolchain', async function () {
        this.timeout(20000);
        const command = await resolvePrima('prima');
        if (command.length === 0) {
            this.skip();
            return;
        }

        const result = await formatText('let  x=1;\nprintln( x );\n', command);
        assert.strictEqual(result.error, undefined);
        assert.strictEqual(result.formatted, 'let x = 1;\nprintln(x);\n');
    });
});
