import inquirer from 'inquirer';
import chalk from 'chalk';
import { getGitService } from '../services/git.js';
import { displaySuccess, displayError, displayInfo } from '../utils/prompt.js';
import { GitHookType } from '../types/index.js';

/**
 * Install git hook command
 */
export async function installHookCommand(options: {
  uninstall?: boolean;
  hookType?: string;
}): Promise<void> {
  const git = getGitService();

  // Check if we're in a git repo
  const isRepo = await git.isGitRepo();
  if (!isRepo) {
    displayError('Not in a Git repository. Please run this command from within a Git repository.');
    process.exit(1);
  }

  // Determine hook type
  let hookType: GitHookType = 'prepare-commit-msg';

  if (options.hookType) {
    if (!['prepare-commit-msg', 'commit-msg'].includes(options.hookType)) {
      displayError(`Invalid hook type: ${options.hookType}`);
      console.log(chalk.dim('Valid options: prepare-commit-msg, commit-msg\n'));
      process.exit(1);
    }
    hookType = options.hookType as GitHookType;
  } else if (!options.uninstall) {
    // Interactive selection
    const { selectedHookType } = await inquirer.prompt([
      {
        type: 'list',
        name: 'selectedHookType',
        message: 'Which hook would you like to install?',
        choices: [
          {
            name: 'prepare-commit-msg - Auto-generate commit message before editing',
            value: 'prepare-commit-msg',
          },
          {
            name: 'commit-msg - Validate commit message format after writing',
            value: 'commit-msg',
          },
        ],
      },
    ]);
    hookType = selectedHookType;
  }

  // Uninstall if requested
  if (options.uninstall) {
    const result = await git.uninstallHook(hookType);

    if (result.success) {
      displaySuccess(result.message || `Uninstalled ${hookType} hook`);
    } else {
      displayError(result.error || `Failed to uninstall ${hookType} hook`);
      process.exit(1);
    }
    return;
  }

  // Confirm installation
  console.log('\n' + chalk.bold('About to install:') + ' ' + chalk.cyan(hookType) + ' hook\n');

  if (hookType === 'prepare-commit-msg') {
    console.log(chalk.dim('This hook will:'));
    console.log(chalk.dim('  - Automatically generate a commit message when you run `git commit`'));
    console.log(chalk.dim('  - Open your editor with the generated message for review'));
    console.log(chalk.dim('  - Skip if you provide -m flag or during merge/rebase'));
    console.log(chalk.dim('  - Skip if GITMSG_SKIP environment variable is set\n'));
  } else {
    console.log(chalk.dim('This hook will:'));
    console.log(chalk.dim('  - Validate your commit message follows Conventional Commits format'));
    console.log(chalk.dim('  - Reject commits with invalid format'));
    console.log(chalk.dim('  - Skip if GITMSG_SKIP environment variable is set\n'));
  }

  const { confirm } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirm',
      message: 'Install this hook?',
      default: true,
    },
  ]);

  if (!confirm) {
    displayInfo('Hook installation cancelled.');
    return;
  }

  // Install the hook
  const result = await git.installHook(hookType);

  if (result.success) {
    displaySuccess(result.message || `Installed ${hookType} hook`);

    console.log(chalk.bold('\nUsage:'));
    if (hookType === 'prepare-commit-msg') {
      console.log(chalk.dim('  Just run `git commit` and the message will be auto-generated.\n'));
      console.log(chalk.dim('  To skip: GITMSG_SKIP=1 git commit -m "your message"\n'));
    } else {
      console.log(chalk.dim('  Your commit messages will be validated automatically.\n'));
      console.log(chalk.dim('  To skip validation: GITMSG_SKIP=1 git commit -m "message"\n'));
    }

    console.log(chalk.dim('To uninstall: gitmsg --install-hook --uninstall\n'));
  } else {
    displayError(result.error || `Failed to install ${hookType} hook`);
    process.exit(1);
  }
}

/**
 * Show hook status
 */
export async function showHookStatus(): Promise<void> {
  const git = getGitService();

  // Check if we're in a git repo
  const isRepo = await git.isGitRepo();
  if (!isRepo) {
    displayError('Not in a Git repository.');
    process.exit(1);
  }

  const hooksDir = await git.getHooksDir();

  console.log('\n' + chalk.bold('Git Hooks Status:'));
  console.log('─'.repeat(50));

  const hooks: GitHookType[] = ['prepare-commit-msg', 'commit-msg'];
  const fs = await import('fs');

  for (const hook of hooks) {
    const hookPath = `${hooksDir}/${hook}`;
    const exists = fs.existsSync(hookPath);

    if (exists) {
      const content = fs.readFileSync(hookPath, 'utf-8');
      const isGitmsg = content.includes('gitmsg');

      if (isGitmsg) {
        console.log(chalk.green(`  ✓ ${hook}`) + chalk.dim(' (installed by gitmsg)'));
      } else {
        console.log(chalk.yellow(`  ○ ${hook}`) + chalk.dim(' (custom hook present)'));
      }
    } else {
      console.log(chalk.dim(`  ○ ${hook}`) + chalk.dim(' (not installed)'));
    }
  }

  console.log('─'.repeat(50));
  console.log(chalk.dim('\nTo install: gitmsg --install-hook'));
  console.log(chalk.dim('To uninstall: gitmsg --install-hook --uninstall\n'));
}
