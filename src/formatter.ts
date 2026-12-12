import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';

import { execFile } from 'child_process';
import { promisify } from 'util';

import { parseCheckJson, type PrimaDiagnostic } from './checker';

const execFileAsync = promisify(execFile);

/** How long a single `prima fmt` invocation may run before it is killed. */
const FORMAT_TIMEOUT_MS = 10_000;
/** Upper bound on captured stdout+stderr, so a runaway toolchain cannot exhaust memory. */
const MAX_OUTPUT_BYTES = 8 * 1024 * 1024;

/** Tuning knobs for {@link formatText}; production callers use the defaults. */
export interface FormatOptions {
    /** How long the `prima fmt` invocation may run before it is killed. */
    timeoutMs?: number;
}

/** Result of one formatting attempt. Exactly one of `formatted`/`error` is set. */
export interface FormatResult {
    /** The formatted source; present only when the run succeeded. */
    formatted?: string;
    /** Why formatting could not run or the source did not parse. */
    error?: string;
}

/** The subset of a rejected `execFile` error that the failure path inspects. */
interface ExecFailure {
    code?: number | string | null;
    killed?: boolean;
    signal?: string | null;
    stdout?: string;
    stderr?: string;
}

/**
 * Format a document's contents with `prima fmt`.
 *
 * The toolchain formats an on-disk path, so the text is written to a temporary
 * `.pra` file first. Formatting only parses the source and never resolves imports,
 * so the temporary directory is safe (unlike `prima check`). On success the
 * formatter's stdout is returned verbatim; the toolchain writes diagnostics to
 * stderr and exits non-zero when the source does not parse.
 */
export async function formatText(
    text: string,
    command: string,
    options: FormatOptions = {},
): Promise<FormatResult> {
    const timeoutMs = options.timeoutMs ?? FORMAT_TIMEOUT_MS;

    let tmpDir: string;
    try {
        tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'prima-fmt-'));
    } catch (err) {
        return { error: `could not create a temporary directory for \`prima fmt\`: ${describeError(err)}` };
    }

    const tmpFile = path.join(tmpDir, 'format.pra');
    try {
        try {
            fs.writeFileSync(tmpFile, text, 'utf8');
        } catch (err) {
            return { error: `could not write the temporary source file for \`prima fmt\`: ${describeError(err)}` };
        }

        try {
            const { stdout } = await execFileAsync(command, ['--json', 'fmt', tmpFile], {
                timeout: timeoutMs,
                maxBuffer: MAX_OUTPUT_BYTES,
                // Keep a console window from flashing on Windows when formatting runs.
                windowsHide: true,
                env: { ...process.env, NO_COLOR: '1', TERM: 'dumb' },
            });
            // An empty result for non-empty source would wipe the document; treat it
            // as a failure instead of trusting a suspiciously silent success.
            if (text.trim().length > 0 && stdout.trim().length === 0) {
                return { error: '`prima fmt` produced no output; the document was left unchanged.' };
            }
            return { formatted: stdout };
        } catch (err) {
            const e = err as ExecFailure;
            if (e.code === 'ENOENT') {
                return { error: `prima executable not found: ${command}` };
            }

            const output = joinStreams(e.stdout, e.stderr);
            if (/unrecognized subcommand|unexpected argument|^Usage:/im.test(output)) {
                return {
                    error: `the installed \`prima\` does not support \`fmt\`; upgrade the Prima toolchain.\n${firstLines(output)}`,
                };
            }

            const diagnostics = parseCheckJson(output);
            const interruption = interruptionMessage(e, timeoutMs);
            if (interruption !== undefined) {
                return { error: `${interruption} The document was left unchanged.` };
            }
            if (diagnostics.length > 0) {
                return { error: describeDiagnostic(diagnostics[0]) };
            }
            const exitCode = typeof e.code === 'number' ? e.code : 2;
            const detail = firstLines(output);
            return {
                error:
                    detail.length > 0
                        ? detail
                        : `\`prima fmt\` exited with code ${exitCode} and reported nothing.`,
            };
        }
    } finally {
        try {
            fs.rmSync(tmpDir, { recursive: true, force: true });
        } catch {
            // Best effort: a transient lock on Windows must not discard a valid result.
        }
    }
}

function describeError(err: unknown): string {
    return err instanceof Error ? err.message : String(err);
}

/** Compose the user-facing message for a parse/format diagnostic. */
function describeDiagnostic(diagnostic: PrimaDiagnostic): string {
    let message = diagnostic.message.length > 0 ? diagnostic.message : 'formatting failed';
    for (const note of diagnostic.notes) {
        message += `\nnote: ${note}`;
    }
    if (diagnostic.help) {
        message += `\nhelp: ${diagnostic.help}`;
    }
    return message;
}

/** Explain a run that was interrupted rather than completing. */
function interruptionMessage(e: ExecFailure, timeoutMs: number): string | undefined {
    if (e.code === 'ETIMEDOUT' || (e.killed === true && e.signal !== undefined)) {
        return `\`prima fmt\` timed out after ${formatSeconds(timeoutMs)} and was killed.`;
    }
    if (e.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
        const mebibytes = Math.round(MAX_OUTPUT_BYTES / (1024 * 1024));
        return `\`prima fmt\` produced more than ${mebibytes} MiB of output and was stopped.`;
    }
    if (typeof e.signal === 'string' && e.signal.length > 0) {
        return `\`prima fmt\` was killed by ${e.signal}.`;
    }
    return undefined;
}

function formatSeconds(milliseconds: number): string {
    const seconds = milliseconds / 1000;
    return `${seconds < 1 ? seconds.toFixed(1) : Math.round(seconds)}s`;
}

/** Join captured streams with a newline so a line from one cannot merge with the other. */
function joinStreams(stdout: string | undefined, stderr: string | undefined): string {
    return [stdout ?? '', stderr ?? ''].filter((s) => s.length > 0).join('\n');
}

/** First few lines of captured output, for an actionable hint. */
function firstLines(output: string): string {
    return output
        .trim()
        .split(/\r?\n/)
        .slice(0, 3)
        .join('\n');
}
