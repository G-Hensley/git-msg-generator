import fs from 'fs';
import path from 'path';
import os from 'os';
import { Config, DEFAULT_CONFIG } from '../types/index.js';

const CONFIG_FILENAME = '.gitmsg.json';
const LEGACY_CONFIG_FILENAME = '.gitmessage-ai.json';

/**
 * Get the global config file path
 */
export function getGlobalConfigPath(): string {
  return path.join(os.homedir(), CONFIG_FILENAME);
}

/**
 * Get the local (project) config file path
 */
export function getLocalConfigPath(): string {
  return path.join(process.cwd(), CONFIG_FILENAME);
}

/**
 * Read a config file
 */
function readConfigFile(filePath: string): Partial<Config> | null {
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(content);
    }
  } catch (error) {
    console.warn(`Warning: Could not read config file ${filePath}:`, error);
  }
  return null;
}

/**
 * Check for legacy config file and migrate if needed
 */
function checkLegacyConfig(): Partial<Config> | null {
  const legacyGlobal = path.join(os.homedir(), LEGACY_CONFIG_FILENAME);
  const legacyLocal = path.join(process.cwd(), LEGACY_CONFIG_FILENAME);

  // Check local first, then global
  for (const legacyPath of [legacyLocal, legacyGlobal]) {
    if (fs.existsSync(legacyPath)) {
      const config = readConfigFile(legacyPath);
      if (config) {
        console.warn(`Note: Found legacy config at ${legacyPath}`);
        console.warn(`Consider renaming to ${CONFIG_FILENAME}`);
        return config;
      }
    }
  }

  return null;
}

/**
 * Get merged configuration from all sources
 */
export function getConfig(): Config {
  // Start with defaults
  let config: Config = { ...DEFAULT_CONFIG };

  // Load global config
  const globalConfig = readConfigFile(getGlobalConfigPath());
  if (globalConfig) {
    config = { ...config, ...globalConfig };
  }

  // Load local config (overrides global)
  const localConfig = readConfigFile(getLocalConfigPath());
  if (localConfig) {
    config = { ...config, ...localConfig };
  }

  // Check for legacy config if no modern config found
  if (!globalConfig && !localConfig) {
    const legacyConfig = checkLegacyConfig();
    if (legacyConfig) {
      config = { ...config, ...legacyConfig };
    }
  }

  // Override with environment variables
  if (process.env.ANTHROPIC_API_KEY) {
    config.anthropicApiKey = process.env.ANTHROPIC_API_KEY;
    if (!globalConfig?.provider && !localConfig?.provider) {
      config.provider = 'anthropic';
    }
  }

  if (process.env.OPENAI_API_KEY) {
    config.openaiApiKey = process.env.OPENAI_API_KEY;
    if (!config.anthropicApiKey && !globalConfig?.provider && !localConfig?.provider) {
      config.provider = 'openai';
    }
  }

  if (process.env.GITMSG_MODEL) {
    config.model = process.env.GITMSG_MODEL;
  }

  return config;
}

/**
 * Save configuration to file
 */
export function saveConfig(config: Partial<Config>, global: boolean = false): void {
  const configPath = global ? getGlobalConfigPath() : getLocalConfigPath();

  // Read existing config
  const existing = readConfigFile(configPath) || {};

  // Merge with new config
  const merged = { ...existing, ...config };

  // Remove undefined values
  const cleaned = Object.fromEntries(Object.entries(merged).filter(([, v]) => v !== undefined));

  // Write to file
  fs.writeFileSync(configPath, JSON.stringify(cleaned, null, 2) + '\n', 'utf-8');
}

/**
 * Initialize a new config file
 */
export function initConfig(global: boolean = false): string {
  const configPath = global ? getGlobalConfigPath() : getLocalConfigPath();

  if (fs.existsSync(configPath)) {
    throw new Error(`Config file already exists at ${configPath}`);
  }

  const initialConfig: Partial<Config> = {
    provider: 'anthropic',
    suggestionsCount: 3,
    includeBody: true,
    subjectMaxLength: 72,
  };

  fs.writeFileSync(configPath, JSON.stringify(initialConfig, null, 2) + '\n', 'utf-8');

  return configPath;
}

/**
 * Check if API key is configured
 */
export function hasApiKey(): boolean {
  const config = getConfig();
  return !!(config.anthropicApiKey || config.openaiApiKey);
}

/**
 * Get config value with a nice display format
 */
export function getConfigDisplay(): string {
  const config = getConfig();
  const globalPath = getGlobalConfigPath();
  const localPath = getLocalConfigPath();

  let output = '\nConfiguration:\n';
  output += '─'.repeat(50) + '\n';

  // Show source files
  output += '\nConfig files:\n';
  output += `  Global: ${fs.existsSync(globalPath) ? globalPath : '(not found)'}\n`;
  output += `  Local:  ${fs.existsSync(localPath) ? localPath : '(not found)'}\n`;

  // Show current settings
  output += '\nCurrent settings:\n';
  output += `  Provider: ${config.provider}\n`;
  output += `  Model: ${config.model || '(default)'}\n`;
  output += `  Anthropic API Key: ${config.anthropicApiKey ? '****' + config.anthropicApiKey.slice(-4) : '(not set)'}\n`;
  output += `  OpenAI API Key: ${config.openaiApiKey ? '****' + config.openaiApiKey.slice(-4) : '(not set)'}\n`;
  output += `  Suggestions count: ${config.suggestionsCount}\n`;
  output += `  Include body: ${config.includeBody}\n`;
  output += `  Subject max length: ${config.subjectMaxLength}\n`;
  output += `  Auto commit: ${config.autoCommit}\n`;

  if (config.customScopes && config.customScopes.length > 0) {
    output += `  Custom scopes: ${config.customScopes.join(', ')}\n`;
  }

  return output;
}

/**
 * Validate configuration
 */
export function validateConfig(config: Partial<Config>): string[] {
  const errors: string[] = [];

  if (config.provider && !['anthropic', 'openai'].includes(config.provider)) {
    errors.push(`Invalid provider: ${config.provider}. Must be 'anthropic' or 'openai'.`);
  }

  if (config.suggestionsCount !== undefined) {
    if (config.suggestionsCount < 1 || config.suggestionsCount > 10) {
      errors.push('suggestionsCount must be between 1 and 10.');
    }
  }

  if (config.subjectMaxLength !== undefined) {
    if (config.subjectMaxLength < 20 || config.subjectMaxLength > 200) {
      errors.push('subjectMaxLength must be between 20 and 200.');
    }
  }

  if (config.maxTokens !== undefined) {
    if (config.maxTokens < 100 || config.maxTokens > 4096) {
      errors.push('maxTokens must be between 100 and 4096.');
    }
  }

  return errors;
}

/**
 * Get the example config content
 */
export function getExampleConfig(): string {
  const example: Partial<Config> = {
    provider: 'anthropic',
    model: 'claude-sonnet-4-20250514',
    suggestionsCount: 3,
    includeBody: true,
    subjectMaxLength: 72,
    bodyMaxLength: 500,
    autoCommit: false,
    customScopes: ['api', 'web', 'core', 'docs'],
  };

  return JSON.stringify(example, null, 2);
}
