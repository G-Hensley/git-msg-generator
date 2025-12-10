import inquirer from 'inquirer';
import chalk from 'chalk';
import { CommitMessage, CommitType, UserSelection, COMMIT_TYPES } from '../types/index.js';
import { formatMessageForDisplay } from './conventional.js';

/**
 * Color functions for consistent styling
 */
const colors = {
  type: (s: string) => chalk.cyan.bold(s),
  scope: (s: string) => chalk.yellow(s),
  subject: (s: string) => chalk.white(s),
  body: (s: string) => chalk.gray(s),
  number: (s: string) => chalk.green.bold(s),
  success: (s: string) => chalk.green(s),
  warning: (s: string) => chalk.yellow(s),
  error: (s: string) => chalk.red(s),
  info: (s: string) => chalk.blue(s),
  dim: (s: string) => chalk.dim(s),
};

/**
 * Display generated commit message options
 */
export function displayOptions(messages: CommitMessage[]): void {
  console.log('\n' + chalk.bold('Generated Commit Messages:'));
  console.log('─'.repeat(60) + '\n');

  for (let i = 0; i < messages.length; i++) {
    console.log(formatMessageForDisplay(messages[i], i + 1, colors));
  }

  console.log('─'.repeat(60));
}

/**
 * Prompt user to select a commit message
 */
export async function promptSelection(messages: CommitMessage[]): Promise<UserSelection> {
  const choices = [
    ...messages.map((msg, index) => ({
      name: `${index + 1}. ${msg.type}${msg.scope ? `(${msg.scope})` : ''}: ${msg.subject}`,
      value: index,
    })),
    new inquirer.Separator(),
    { name: 'e. Edit selected message', value: 'edit' },
    { name: 'r. Regenerate with different prompt', value: 'regenerate' },
    { name: 'm. Write message manually', value: 'manual' },
    { name: 'c. Cancel', value: 'cancel' },
  ];

  const { action } = await inquirer.prompt([
    {
      type: 'list',
      name: 'action',
      message: 'Select a commit message:',
      choices,
      pageSize: 10,
    },
  ]);

  if (typeof action === 'number') {
    return {
      action: 'commit',
      selectedMessage: messages[action],
    };
  }

  if (action === 'edit') {
    // First select which message to edit
    const { messageIndex } = await inquirer.prompt([
      {
        type: 'list',
        name: 'messageIndex',
        message: 'Which message would you like to edit?',
        choices: messages.map((msg, index) => ({
          name: `${index + 1}. ${msg.fullMessage.split('\n')[0]}`,
          value: index,
        })),
      },
    ]);

    const selectedMessage = messages[messageIndex];
    const editedMessage = await promptEditMessage(selectedMessage);

    return {
      action: 'edit',
      selectedMessage,
      editedMessage,
    };
  }

  if (action === 'regenerate') {
    const { prompt } = await inquirer.prompt([
      {
        type: 'input',
        name: 'prompt',
        message: 'Enter additional instructions for regeneration:',
        validate: (input: string) => input.trim().length > 0 || 'Please enter some instructions',
      },
    ]);

    return {
      action: 'regenerate',
      regeneratePrompt: prompt,
    };
  }

  if (action === 'manual') {
    const manualMessage = await promptManualMessage();
    return {
      action: 'manual',
      editedMessage: manualMessage,
    };
  }

  return { action: 'cancel' };
}

/**
 * Prompt user to edit a commit message
 */
export async function promptEditMessage(message: CommitMessage): Promise<string> {
  const { type } = await inquirer.prompt([
    {
      type: 'list',
      name: 'type',
      message: 'Commit type:',
      default: message.type,
      choices: COMMIT_TYPES.map((t) => ({
        name: `${t.emoji} ${t.type}: ${t.description}`,
        value: t.type,
      })),
    },
  ]);

  const { scope } = await inquirer.prompt([
    {
      type: 'input',
      name: 'scope',
      message: 'Scope (optional):',
      default: message.scope || '',
    },
  ]);

  const { subject } = await inquirer.prompt([
    {
      type: 'input',
      name: 'subject',
      message: 'Subject:',
      default: message.subject,
      validate: (input: string) => {
        if (input.trim().length === 0) return 'Subject is required';
        if (input.length > 72) return 'Subject must be 72 characters or less';
        return true;
      },
    },
  ]);

  const { includeBody } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'includeBody',
      message: 'Include body?',
      default: !!message.body,
    },
  ]);

  let body = '';
  if (includeBody) {
    const { bodyText } = await inquirer.prompt([
      {
        type: 'editor',
        name: 'bodyText',
        message: 'Enter commit body:',
        default: message.body || '',
      },
    ]);
    body = bodyText.trim();
  }

  // Build the full message
  let fullMessage = type;
  if (scope) {
    fullMessage += `(${scope})`;
  }
  fullMessage += `: ${subject}`;

  if (body) {
    fullMessage += `\n\n${body}`;
  }

  return fullMessage;
}

/**
 * Prompt user to write a message manually
 */
export async function promptManualMessage(): Promise<string> {
  console.log(chalk.blue('\nConventional Commits format: type(scope): subject\n'));
  console.log(chalk.dim('Types: feat, fix, docs, style, refactor, test, chore, perf, ci, build, revert\n'));

  const { type } = await inquirer.prompt([
    {
      type: 'list',
      name: 'type',
      message: 'Commit type:',
      choices: COMMIT_TYPES.map((t) => ({
        name: `${t.emoji} ${t.type}: ${t.description}`,
        value: t.type,
      })),
    },
  ]);

  const { scope } = await inquirer.prompt([
    {
      type: 'input',
      name: 'scope',
      message: 'Scope (optional):',
    },
  ]);

  const { subject } = await inquirer.prompt([
    {
      type: 'input',
      name: 'subject',
      message: 'Subject:',
      validate: (input: string) => {
        if (input.trim().length === 0) return 'Subject is required';
        if (input.length > 72) return 'Subject must be 72 characters or less';
        return true;
      },
    },
  ]);

  const { includeBody } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'includeBody',
      message: 'Include body?',
      default: false,
    },
  ]);

  let body = '';
  if (includeBody) {
    const { bodyText } = await inquirer.prompt([
      {
        type: 'editor',
        name: 'bodyText',
        message: 'Enter commit body (opens editor):',
      },
    ]);
    body = bodyText.trim();
  }

  // Build the full message
  let fullMessage = type;
  if (scope) {
    fullMessage += `(${scope})`;
  }
  fullMessage += `: ${subject}`;

  if (body) {
    fullMessage += `\n\n${body}`;
  }

  return fullMessage;
}

/**
 * Prompt for confirmation before committing
 */
export async function promptConfirmCommit(message: string): Promise<boolean> {
  console.log('\n' + chalk.bold('Commit message preview:'));
  console.log('─'.repeat(60));
  console.log(chalk.green(message));
  console.log('─'.repeat(60) + '\n');

  const { confirm } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirm',
      message: 'Create this commit?',
      default: true,
    },
  ]);

  return confirm;
}

/**
 * Prompt for API key setup
 */
export async function promptApiKeySetup(): Promise<{ provider: 'anthropic' | 'openai'; apiKey: string }> {
  console.log(chalk.yellow('\nNo API key configured. Let\'s set one up.\n'));

  const { provider } = await inquirer.prompt([
    {
      type: 'list',
      name: 'provider',
      message: 'Which AI provider would you like to use?',
      choices: [
        { name: 'Anthropic (Claude)', value: 'anthropic' },
        { name: 'OpenAI (GPT-4)', value: 'openai' },
      ],
    },
  ]);

  const keyName = provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY';
  const keyUrl =
    provider === 'anthropic'
      ? 'https://console.anthropic.com/account/keys'
      : 'https://platform.openai.com/api-keys';

  console.log(chalk.blue(`\nGet your API key from: ${keyUrl}\n`));

  const { apiKey } = await inquirer.prompt([
    {
      type: 'password',
      name: 'apiKey',
      message: `Enter your ${keyName}:`,
      mask: '*',
      validate: (input: string) => input.trim().length > 0 || 'API key is required',
    },
  ]);

  const { saveToConfig } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'saveToConfig',
      message: 'Save API key to global config file?',
      default: true,
    },
  ]);

  if (saveToConfig) {
    console.log(chalk.dim(`\nNote: You can also set the ${keyName} environment variable.\n`));
  }

  return { provider, apiKey };
}

/**
 * Prompt for commit type selection
 */
export async function promptCommitType(): Promise<CommitType> {
  const { type } = await inquirer.prompt([
    {
      type: 'list',
      name: 'type',
      message: 'Select commit type:',
      choices: COMMIT_TYPES.map((t) => ({
        name: `${t.emoji} ${t.type.padEnd(10)} ${t.description}`,
        value: t.type,
      })),
      pageSize: 12,
    },
  ]);

  return type;
}

/**
 * Prompt for scope input
 */
export async function promptScope(suggestions: string[] = []): Promise<string | undefined> {
  const choices = [
    { name: '(none)', value: '' },
    ...suggestions.map((s) => ({ name: s, value: s })),
    { name: 'Enter custom scope...', value: '__custom__' },
  ];

  const { scope } = await inquirer.prompt([
    {
      type: 'list',
      name: 'scope',
      message: 'Select scope:',
      choices,
    },
  ]);

  if (scope === '__custom__') {
    const { customScope } = await inquirer.prompt([
      {
        type: 'input',
        name: 'customScope',
        message: 'Enter custom scope:',
      },
    ]);
    return customScope || undefined;
  }

  return scope || undefined;
}

/**
 * Display success message
 */
export function displaySuccess(message: string): void {
  console.log('\n' + colors.success('✓ ' + message) + '\n');
}

/**
 * Display error message
 */
export function displayError(message: string): void {
  console.log('\n' + colors.error('✗ ' + message) + '\n');
}

/**
 * Display warning message
 */
export function displayWarning(message: string): void {
  console.log('\n' + colors.warning('⚠ ' + message) + '\n');
}

/**
 * Display info message
 */
export function displayInfo(message: string): void {
  console.log('\n' + colors.info('ℹ ' + message) + '\n');
}

/**
 * Export colors for external use
 */
export { colors };
