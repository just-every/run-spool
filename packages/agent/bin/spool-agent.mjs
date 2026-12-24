#!/usr/bin/env node
import { AgentError, HELP, parseArgs } from '../src/options.mjs';
import { configuration, request } from '../src/transport.mjs';
import { markdown } from '../src/format.mjs';
import { packetMarkdown } from '../src/packet-markdown.mjs';
import { readProposal } from '../src/proposal.mjs';

try {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) process.stdout.write(HELP);
  else {
    const config = await configuration(options);
    if (options.command === 'mcp') {
      // HTTP commands load only built-in Node modules; SDK is optional to those commands.
      const { startMcp } = await import('../src/mcp.mjs');
      await startMcp(config);
    } else {
      // Only what the tool takes goes out; the key, format and time limit are this command's own.
      const { issue, state, limit } = options;
      const [operation, input] = {
        issues: ['list_issues', { state, ...limit === undefined ? {} : { limit } }], packet: ['get_packet', { issue }], outcomes: ['get_outcomes', {}],
        propose: ['propose_grouping', options.command === 'propose' && await readProposal(options)], proposals: ['list_grouping_proposals', {}],
      }[options.command];
      const value = await request(config, operation, input);
      process.stdout.write(options.format === 'json' ? `${JSON.stringify(value, null, 2)}\n` : options.command === 'packet' ? packetMarkdown(value) : markdown(value));
    }
  }
} catch (error) {
  const safe = error instanceof AgentError ? error : new AgentError('Spool agent is unavailable; check the local installation.');
  process.stderr.write(markdown({ error: safe.message, exitCode: safe.exitCode }));
  process.exitCode = safe.exitCode;
}
