import inquirer from 'inquirer';
import chalk from 'chalk';
import fs from 'fs';
import {
  getConfig,
  saveConfig,
  getConfigDisplay,
  initConfig,
  getGlobalConfigPath,
  getLocalConfigPath,
  getExampleConfig,
  validateConfig,
} from '../utils/config.js';
import { displaySuccess, displayError, displayInfo } from '../utils/prompt.js';
import { AIProvider, Config } from '../types/index.js';

/**
 * Interactive configuration command
 */
export async function configCommand(options: {
  init?: boolean;
  global?: boolean;
  show?: boolean;
  set?: string;
  get?: string;
}): Promise<void> {
  // Show current config
  if (options.show || (!options.init && !options.set && !options.get)) {
    console.log(getConfigDisplay());

    if (!options.show) {
      // Offer to configure if not just showing
      const { action } = await inquirer.prompt([
        {
          type: 'list',
          name: 'action',
          message: 'What would you like to do?',
          choices: [
            { name: 'Edit configuration', value: 'edit' },
            { name: 'Initialize new config file', value: 'init' },
            { name: 'Set a specific value', value: 'set' },
            { name: 'Exit', value: 'exit' },
          ],
        },
      ]);

      if (action === 'edit') {
        await interactiveConfig(options.global || false);
      } else if (action === 'init') {
        await initConfigCommand(options.global || false);
      } else if (action === 'set') {
        await setConfigValue(options.global || false);
      }
    }
    return;
  }

  // Initialize new config
  if (options.init) {
    await initConfigCommand(options.global || false);
    return;
  }

  // Set a value
  if (options.set) {
    await parseAndSetValue(options.set, options.global || false);
    return;
  }

  // Get a value
  if (options.get) {
    const config = getConfig();
    const key = options.get as keyof Config;
    const value = config[key];

    if (value !== undefined) {
      console.log(value);
    } else {
      displayError(`Config key '${options.get}' not found`);
      process.exit(1);
    }
  }
}

/**
 * Initialize a new config file
 */
async function initConfigCommand(global: boolean): Promise<void> {
  const configPath = global ? getGlobalConfigPath() : getLocalConfigPath();

  if (fs.existsSync(configPath)) {
    const { overwrite } = await inquirer.prompt([
      {
        type: 'confirm',
        name: 'overwrite',
        message: `Config file already exists at ${configPath}. Overwrite?`,
        default: false,
      },
    ]);

    if (!overwrite) {
      displayInfo('Config initialization cancelled.');
      return;
    }

    fs.unlinkSync(configPath);
  }

  try {
    const path = initConfig(global);
    displaySuccess(`Config file created at ${path}`);
    console.log(chalk.dim('\nExample configuration:\n'));
    console.log(getExampleConfig());
    console.log();
  } catch (error) {
    displayError(error instanceof Error ? error.message : 'Failed to create config');
    process.exit(1);
  }
}

/**
 * Interactive configuration editor
 */
async function interactiveConfig(global: boolean): Promise<void> {
  const current = getConfig();

  console.log(chalk.bold('\nConfigure gitmsg:\n'));

  // Provider selection
  const { provider } = await inquirer.prompt([
    {
      type: 'list',
      name: 'provider',
      message: 'AI Provider:',
      default: current.provider,
      choices: [
        { name: 'Anthropic (Claude)', value: 'anthropic' },
        { name: 'OpenAI (GPT)', value: 'openai' },
      ],
    },
  ]);

  // API Key for selected provider
  const keyField = provider === 'anthropic' ? 'anthropicApiKey' : 'openaiApiKey';
  const currentKey = current[keyField];

  const { updateKey } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'updateKey',
      message: currentKey
        ? `Update API key? (current: ****${currentKey.slice(-4)})`
        : 'Set API key?',
      default: !currentKey,
    },
  ]);

  let apiKey: string | undefined;
  if (updateKey) {
    const { key } = await inquirer.prompt([
      {
        type: 'password',
        name: 'key',
        message: `Enter ${provider === 'anthropic' ? 'ANTHROPIC_API_KEY' : 'OPENAI_API_KEY'}:`,
        mask: '*',
      },
    ]);
    apiKey = key;
  }

  // Model selection
  const defaultModels = {
    anthropic: ['claude-sonnet-4-20250514', 'claude-3-5-haiku-20241022', 'claude-opus-4-20250514'],
    openai: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo'],
  };

  const { model } = await inquirer.prompt([
    {
      type: 'list',
      name: 'model',
      message: 'Model:',
      default: current.model || defaultModels[provider as AIProvider][0],
      choices: [
        ...defaultModels[provider as AIProvider].map((m) => ({ name: m, value: m })),
        { name: 'Custom...', value: '__custom__' },
      ],
    },
  ]);

  let selectedModel = model;
  if (model === '__custom__') {
    const { customModel } = await inquirer.prompt([
      {
        type: 'input',
        name: 'customModel',
        message: 'Enter model name:',
      },
    ]);
    selectedModel = customModel;
  }

  // Suggestions count
  const { suggestionsCount } = await inquirer.prompt([
    {
      type: 'number',
      name: 'suggestionsCount',
      message: 'Number of suggestions to generate (1-5):',
      default: current.suggestionsCount || 3,
      validate: (input: number) => {
        if (input < 1 || input > 5) return 'Must be between 1 and 5';
        return true;
      },
    },
  ]);

  // Include body
  const { includeBody } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'includeBody',
      message: 'Include commit body in suggestions?',
      default: current.includeBody ?? true,
    },
  ]);

  // Subject max length
  const { subjectMaxLength } = await inquirer.prompt([
    {
      type: 'number',
      name: 'subjectMaxLength',
      message: 'Maximum subject line length:',
      default: current.subjectMaxLength || 72,
      validate: (input: number) => {
        if (input < 20 || input > 200) return 'Must be between 20 and 200';
        return true;
      },
    },
  ]);

  // Custom scopes
  const { addScopes } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'addScopes',
      message: 'Add custom scopes?',
      default: !!current.customScopes?.length,
    },
  ]);

  let customScopes: string[] = [];
  if (addScopes) {
    const { scopes } = await inquirer.prompt([
      {
        type: 'input',
        name: 'scopes',
        message: 'Enter scopes (comma-separated):',
        default: current.customScopes?.join(', ') || '',
      },
    ]);
    customScopes = scopes
      .split(',')
      .map((s: string) => s.trim())
      .filter(Boolean);
  }

  // Build config object
  const newConfig: Partial<Config> = {
    provider: provider as AIProvider,
    model: selectedModel,
    suggestionsCount,
    includeBody,
    subjectMaxLength,
  };

  if (apiKey) {
    if (provider === 'anthropic') {
      newConfig.anthropicApiKey = apiKey;
    } else {
      newConfig.openaiApiKey = apiKey;
    }
  }

  if (customScopes.length > 0) {
    newConfig.customScopes = customScopes;
  }

  // Validate
  const errors = validateConfig(newConfig);
  if (errors.length > 0) {
    displayError('Invalid configuration:');
    errors.forEach((e) => console.log(chalk.red(`  - ${e}`)));
    process.exit(1);
  }

  // Save
  const { confirm } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirm',
      message: `Save to ${global ? 'global' : 'local'} config?`,
      default: true,
    },
  ]);

  if (confirm) {
    saveConfig(newConfig, global);
    const configPath = global ? getGlobalConfigPath() : getLocalConfigPath();
    displaySuccess(`Configuration saved to ${configPath}`);
  } else {
    displayInfo('Configuration not saved.');
  }
}

/**
 * Set a specific config value
 */
async function setConfigValue(global: boolean): Promise<void> {
  const configKeys = [
    'provider',
    'model',
    'anthropicApiKey',
    'openaiApiKey',
    'suggestionsCount',
    'includeBody',
    'subjectMaxLength',
    'bodyMaxLength',
    'autoCommit',
  ];

  const { key } = await inquirer.prompt([
    {
      type: 'list',
      name: 'key',
      message: 'Select config key:',
      choices: configKeys,
    },
  ]);

  let value: string | number | boolean;

  switch (key) {
    case 'provider':
      const { provider } = await inquirer.prompt([
        {
          type: 'list',
          name: 'provider',
          message: 'Select provider:',
          choices: ['anthropic', 'openai'],
        },
      ]);
      value = provider;
      break;

    case 'anthropicApiKey':
    case 'openaiApiKey':
      const { apiKey } = await inquirer.prompt([
        {
          type: 'password',
          name: 'apiKey',
          message: `Enter ${key}:`,
          mask: '*',
        },
      ]);
      value = apiKey;
      break;

    case 'includeBody':
    case 'autoCommit':
      const { boolValue } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'boolValue',
          message: `Set ${key}:`,
        },
      ]);
      value = boolValue;
      break;

    default:
      const { inputValue } = await inquirer.prompt([
        {
          type: 'input',
          name: 'inputValue',
          message: `Enter value for ${key}:`,
        },
      ]);
      // Try to parse as number
      value = isNaN(Number(inputValue)) ? inputValue : Number(inputValue);
  }

  saveConfig({ [key]: value }, global);
  displaySuccess(`Set ${key} = ${key.includes('Key') ? '****' : value}`);
}

/**
 * Parse and set a value from command line
 */
async function parseAndSetValue(setArg: string, global: boolean): Promise<void> {
  const match = setArg.match(/^([^=]+)=(.+)$/);

  if (!match) {
    displayError('Invalid format. Use: --set key=value');
    process.exit(1);
  }

  const [, key, rawValue] = match;
  let value: string | number | boolean = rawValue;

  // Parse boolean values
  if (rawValue.toLowerCase() === 'true') {
    value = true;
  } else if (rawValue.toLowerCase() === 'false') {
    value = false;
  } else if (!isNaN(Number(rawValue))) {
    value = Number(rawValue);
  }

  const errors = validateConfig({ [key]: value } as Partial<Config>);
  if (errors.length > 0) {
    displayError(errors[0]);
    process.exit(1);
  }

  saveConfig({ [key]: value } as Partial<Config>, global);
  displaySuccess(`Set ${key} = ${key.includes('Key') ? '****' : value}`);
}
