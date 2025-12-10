#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { generateCommand, hookModeCommand } from './commands/generate.js';
import { installHookCommand, showHookStatus } from './commands/install-hook.js';
import { configCommand } from './commands/config.js';
import { CommitType, COMMIT_TYPES } from './types/index.js';

// Package info (imported dynamically to avoid issues with ESM)
const VERSION = '1.0.0';
const NAME = 'git-msg';

/**
 * Main CLI program
 */
const program = new Command();

program
  .name(NAME)
  .description('AI-powered conventional commit message generator')
  .version(VERSION, '-v, --version', 'Display version number')
  .option('-p, --preview', 'Preview suggestions without committing')
  .option('-d, --dry-run', 'Generate messages but do not commit')
  .option('-t, --type <type>', 'Force a specific commit type', validateType)
  .option('-s, --scope <scope>', 'Force a specific scope')
  .option('-c, --count <number>', 'Number of suggestions to generate', parseCount)
  .option('--model <model>', 'Override AI model')
  .option('--verbose', 'Show detailed output')
  .option('--hook <file>', 'Run in hook mode (internal use)')
  .action(async (options) => {
    try {
      // Hook mode for prepare-commit-msg
      if (options.hook) {
        await hookModeCommand(options.hook);
        return;
      }

      // Normal generation mode
      await generateCommand({
        preview: options.preview,
        dryRun: options.dryRun,
        type: options.type,
        scope: options.scope,
        count: options.count,
        model: options.model,
      });
    } catch (error) {
      handleError(error);
    }
  });

/**
 * Install hook subcommand
 */
program
  .command('install-hook')
  .description('Install git hook for automatic commit message generation')
  .option('-t, --type <type>', 'Hook type (prepare-commit-msg or commit-msg)')
  .option('-u, --uninstall', 'Uninstall the hook')
  .option('--status', 'Show hook installation status')
  .action(async (options) => {
    try {
      if (options.status) {
        await showHookStatus();
      } else {
        await installHookCommand({
          hookType: options.type,
          uninstall: options.uninstall,
        });
      }
    } catch (error) {
      handleError(error);
    }
  });

// Alias for install-hook
program
  .option('--install-hook', 'Install git hook (shorthand for install-hook command)')
  .option('--uninstall', 'Uninstall the hook (use with --install-hook)');

/**
 * Config subcommand
 */
program
  .command('config')
  .description('View and edit configuration')
  .option('-i, --init', 'Initialize a new config file')
  .option('-g, --global', 'Use global config file')
  .option('-s, --show', 'Show current configuration')
  .option('--set <key=value>', 'Set a config value')
  .option('--get <key>', 'Get a config value')
  .action(async (options) => {
    try {
      await configCommand(options);
    } catch (error) {
      handleError(error);
    }
  });

/**
 * Types subcommand - show available commit types
 */
program
  .command('types')
  .description('Show available commit types')
  .action(() => {
    console.log('\n' + chalk.bold('Conventional Commit Types:'));
    console.log('─'.repeat(50) + '\n');

    for (const type of COMMIT_TYPES) {
      console.log(`  ${type.emoji}  ${chalk.cyan(type.type.padEnd(10))} ${chalk.dim(type.description)}`);
    }

    console.log('\n' + chalk.dim('Usage: gitmsg --type <type>\n'));
  });

/**
 * Examples subcommand
 */
program
  .command('examples')
  .description('Show commit message examples')
  .action(() => {
    console.log('\n' + chalk.bold('Conventional Commit Examples:'));
    console.log('─'.repeat(60) + '\n');

    const examples = [
      { msg: 'feat(auth): add OAuth2 login support', desc: 'New feature in auth module' },
      { msg: 'fix(api): prevent null pointer in user validation', desc: 'Bug fix' },
      { msg: 'docs(readme): update installation instructions', desc: 'Documentation' },
      { msg: 'style(button): fix indentation in Button component', desc: 'Code style' },
      { msg: 'refactor(core): extract validation into utility', desc: 'Restructuring' },
      { msg: 'test(auth): add tests for login flow', desc: 'Adding tests' },
      { msg: 'chore(deps): update dependencies to latest', desc: 'Maintenance' },
      { msg: 'perf(api): add caching for frequent queries', desc: 'Performance' },
      { msg: 'ci(github): add automated release workflow', desc: 'CI/CD' },
      { msg: 'feat(api)!: change response format', desc: 'Breaking change' },
    ];

    for (const { msg, desc } of examples) {
      console.log(`  ${chalk.green(msg)}`);
      console.log(`  ${chalk.dim(desc)}\n`);
    }

    console.log(chalk.dim('Format: type(scope): subject\n'));
    console.log(chalk.dim('Use ! after scope for breaking changes.\n'));
  });

/**
 * Parse the program arguments
 */
async function main() {
  // Handle shorthand --install-hook flag
  const args = process.argv.slice(2);
  const installHookIndex = args.indexOf('--install-hook');

  if (installHookIndex !== -1) {
    const uninstall = args.includes('--uninstall');
    await installHookCommand({ uninstall });
    return;
  }

  // Normal command parsing
  await program.parseAsync(process.argv);
}

/**
 * Validate commit type
 */
function validateType(value: string): CommitType {
  const validTypes = COMMIT_TYPES.map((t) => t.type);
  if (!validTypes.includes(value as CommitType)) {
    console.error(chalk.red(`Invalid commit type: ${value}`));
    console.error(chalk.dim(`Valid types: ${validTypes.join(', ')}`));
    process.exit(1);
  }
  return value as CommitType;
}

/**
 * Parse count option
 */
function parseCount(value: string): number {
  const count = parseInt(value, 10);
  if (isNaN(count) || count < 1 || count > 10) {
    console.error(chalk.red('Count must be a number between 1 and 10'));
    process.exit(1);
  }
  return count;
}

/**
 * Handle errors gracefully
 */
function handleError(error: unknown): void {
  if (error instanceof Error) {
    if (error.message.includes('API')) {
      console.error(chalk.red('\n✗ API Error: ' + error.message));
      console.error(chalk.dim('Check your API key configuration.'));
    } else {
      console.error(chalk.red('\n✗ Error: ' + error.message));
    }

    if (process.env.DEBUG) {
      console.error(chalk.dim('\nStack trace:'));
      console.error(chalk.dim(error.stack));
    }
  } else {
    console.error(chalk.red('\n✗ An unexpected error occurred'));
  }

  process.exit(1);
}

// Run the CLI
main().catch(handleError);
