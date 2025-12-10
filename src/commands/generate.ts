import ora from 'ora';
import chalk from 'chalk';
import fs from 'fs';
import { getGitService } from '../services/git.js';
import { getAIService } from '../services/ai.js';
import { analyzeChanges, formatChangesForDisplay } from '../services/analyzer.js';
import { getConfig, saveConfig, hasApiKey } from '../utils/config.js';
import {
  displayOptions,
  promptSelection,
  promptConfirmCommit,
  promptApiKeySetup,
  displaySuccess,
  displayError,
  displayWarning,
  displayInfo,
} from '../utils/prompt.js';
import { CommitType, GenerateOptions, CommitMessage } from '../types/index.js';

/**
 * Main generate command handler
 */
export async function generateCommand(options: GenerateOptions): Promise<void> {
  const git = getGitService();

  // Check if we're in a git repo
  const isRepo = await git.isGitRepo();
  if (!isRepo) {
    displayError('Not in a Git repository. Please run this command from within a Git repository.');
    process.exit(1);
  }

  // Check for staged changes
  const hasStagedChanges = await git.hasStagedChanges();
  if (!hasStagedChanges) {
    displayWarning('No staged changes found.');
    console.log(chalk.dim('Stage your changes first with: git add <files>'));
    console.log(chalk.dim('Or stage all changes with: git add -A\n'));
    process.exit(1);
  }

  // Check for merge state
  const isInMerge = await git.isInMergeState();
  if (isInMerge) {
    displayWarning('Repository is in a merge state.');
    console.log(chalk.dim('Please complete or abort the merge before using gitmsg.\n'));
    process.exit(1);
  }

  // Check for API key
  if (!hasApiKey()) {
    const { provider, apiKey } = await promptApiKeySetup();

    // Save to config
    saveConfig(
      {
        provider,
        [provider === 'anthropic' ? 'anthropicApiKey' : 'openaiApiKey']: apiKey,
      },
      true // global config
    );

    displaySuccess('API key saved to global config.');
  }

  // Get staged changes
  const spinner = ora('Analyzing staged changes...').start();
  let changes;
  try {
    changes = await git.getStagedChanges();
    spinner.succeed('Staged changes analyzed');
  } catch (error) {
    spinner.fail('Failed to analyze staged changes');
    displayError(error instanceof Error ? error.message : 'Unknown error');
    process.exit(1);
  }

  // Display changes summary
  console.log(formatChangesForDisplay(changes));

  // Analyze changes for suggestions
  const analysis = analyzeChanges(changes);

  if (options.preview) {
    console.log(chalk.bold('\nChange Analysis:'));
    console.log(`  Suggested type: ${chalk.cyan(analysis.suggestedType)}`);
    if (analysis.suggestedScope) {
      console.log(`  Suggested scope: ${chalk.yellow(analysis.suggestedScope)}`);
    }
    console.log(`  Complexity: ${analysis.complexity}`);
    console.log(`  Confidence: ${Math.round(analysis.confidence * 100)}%`);
    if (analysis.isBreaking) {
      console.log(chalk.red('  Breaking changes detected!'));
    }
  }

  // Generate commit messages
  const config = getConfig();
  const aiService = getAIService();

  spinner.start('Generating commit messages...');

  let messages: CommitMessage[];
  try {
    const result = await aiService.generateMessages(changes, {
      type: options.type as CommitType,
      scope: options.scope,
      count: options.count || config.suggestionsCount || 3,
    });

    messages = result.messages;
    spinner.succeed(
      `Generated ${messages.length} commit message options` +
        (result.tokensUsed ? chalk.dim(` (${result.tokensUsed} tokens)`) : '')
    );
  } catch (error) {
    spinner.fail('Failed to generate commit messages');

    if (error instanceof Error && error.message.includes('API')) {
      displayError(error.message);
      console.log(chalk.dim('Check your API key and try again.'));
    } else {
      displayError(error instanceof Error ? error.message : 'Unknown error');
    }

    // Offer manual mode as fallback
    console.log(chalk.dim('\nYou can write a commit message manually with: gitmsg --manual\n'));
    process.exit(1);
  }

  // Preview mode - just show the options
  if (options.preview) {
    displayOptions(messages);
    console.log(chalk.dim('Preview mode - no commit created.\n'));
    return;
  }

  // Dry run mode - show but don't commit
  if (options.dryRun) {
    displayOptions(messages);
    console.log(chalk.dim('Dry run mode - no commit created.\n'));
    console.log(chalk.dim('Run without --dry-run to create a commit.\n'));
    return;
  }

  // Interactive selection
  let selectedMessage: string | undefined;
  let shouldCommit = false;

  while (!shouldCommit) {
    displayOptions(messages);

    const selection = await promptSelection(messages);

    switch (selection.action) {
      case 'commit':
        if (selection.selectedMessage) {
          selectedMessage = selection.selectedMessage.fullMessage;
          shouldCommit = await promptConfirmCommit(selectedMessage);
        }
        break;

      case 'edit':
        if (selection.editedMessage) {
          selectedMessage = selection.editedMessage;
          shouldCommit = await promptConfirmCommit(selectedMessage);
        }
        break;

      case 'regenerate':
        if (selection.regeneratePrompt) {
          spinner.start('Regenerating commit messages...');
          try {
            const result = await aiService.regenerateWithInstructions(
              changes,
              selection.regeneratePrompt,
              messages
            );
            messages = result.messages;
            spinner.succeed('Regenerated commit messages');
          } catch (error) {
            spinner.fail('Failed to regenerate');
            displayError(error instanceof Error ? error.message : 'Unknown error');
          }
        }
        break;

      case 'manual':
        if (selection.editedMessage) {
          selectedMessage = selection.editedMessage;
          shouldCommit = await promptConfirmCommit(selectedMessage);
        }
        break;

      case 'cancel':
        displayInfo('Commit cancelled.');
        return;
    }
  }

  // Create the commit
  if (selectedMessage) {
    spinner.start('Creating commit...');

    const result = await git.commit(selectedMessage);

    if (result.success) {
      spinner.succeed('Commit created');
      displaySuccess(result.message || 'Commit created successfully!');
    } else {
      spinner.fail('Failed to create commit');
      displayError(result.error || 'Unknown error');
      process.exit(1);
    }
  }
}

/**
 * Hook mode - non-interactive for prepare-commit-msg hook
 */
export async function hookModeCommand(commitMsgFile: string): Promise<void> {
  const git = getGitService();

  // Check basic requirements
  const isRepo = await git.isGitRepo();
  if (!isRepo) {
    process.exit(0); // Silent exit in hook mode
  }

  const hasStagedChanges = await git.hasStagedChanges();
  if (!hasStagedChanges) {
    process.exit(0);
  }

  // Check for API key
  if (!hasApiKey()) {
    console.error('gitmsg: No API key configured. Skipping automatic message generation.');
    process.exit(0);
  }

  try {
    // Get staged changes
    const changes = await git.getStagedChanges();

    // Generate a single commit message
    const aiService = getAIService();
    const result = await aiService.generateMessages(changes, { count: 1 });

    if (result.messages.length > 0) {
      const message = result.messages[0].fullMessage;

      // Write to the commit message file
      fs.writeFileSync(commitMsgFile, message + '\n', 'utf-8');
    }
  } catch (error) {
    // Silent failure in hook mode - let user write their own message
    console.error(`gitmsg: ${error instanceof Error ? error.message : 'Error generating message'}`);
  }

  process.exit(0);
}
