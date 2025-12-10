/**
 * Conventional commit types as per specification
 */
export type CommitType =
  | 'feat'
  | 'fix'
  | 'docs'
  | 'style'
  | 'refactor'
  | 'test'
  | 'chore'
  | 'perf'
  | 'ci'
  | 'build'
  | 'revert';

/**
 * AI provider options
 */
export type AIProvider = 'anthropic' | 'openai';

/**
 * File change status in Git
 */
export type FileStatus = 'added' | 'modified' | 'deleted' | 'renamed' | 'copied';

/**
 * Information about a changed file
 */
export interface FileChange {
  path: string;
  status: FileStatus;
  additions: number;
  deletions: number;
  diff: string;
  binary: boolean;
  oldPath?: string; // For renamed files
}

/**
 * Summary of all staged changes
 */
export interface StagedChanges {
  files: FileChange[];
  totalAdditions: number;
  totalDeletions: number;
  summary: string;
}

/**
 * A generated commit message with metadata
 */
export interface CommitMessage {
  type: CommitType;
  scope?: string;
  subject: string;
  body?: string;
  breaking?: boolean;
  fullMessage: string;
}

/**
 * Options for generating commit messages
 */
export interface GenerateOptions {
  type?: CommitType;
  scope?: string;
  preview?: boolean;
  dryRun?: boolean;
  count?: number;
  model?: string;
}

/**
 * CLI command options
 */
export interface CLIOptions extends GenerateOptions {
  installHook?: boolean;
  config?: boolean;
  verbose?: boolean;
}

/**
 * Application configuration
 */
export interface Config {
  // AI Provider settings
  provider: AIProvider;
  anthropicApiKey?: string;
  openaiApiKey?: string;
  model?: string;
  maxTokens?: number;

  // Commit message settings
  defaultType?: CommitType;
  customTypes?: Record<string, string>;
  customScopes?: string[];
  includeBody?: boolean;
  subjectMaxLength?: number;
  bodyMaxLength?: number;

  // Behavior settings
  autoCommit?: boolean;
  suggestionsCount?: number;
  timeout?: number;

  // Templates
  promptTemplate?: string;
}

/**
 * Result from AI generation
 */
export interface AIGenerationResult {
  messages: CommitMessage[];
  tokensUsed?: number;
  model?: string;
}

/**
 * Commit type metadata
 */
export interface CommitTypeInfo {
  type: CommitType;
  description: string;
  emoji?: string;
}

/**
 * Analysis result for determining commit type
 */
export interface ChangeAnalysis {
  suggestedType: CommitType;
  suggestedScope?: string;
  confidence: number;
  reasoning: string;
  isBreaking: boolean;
  complexity: 'simple' | 'moderate' | 'complex';
}

/**
 * User selection result
 */
export interface UserSelection {
  action: 'commit' | 'edit' | 'regenerate' | 'cancel' | 'manual';
  selectedMessage?: CommitMessage;
  editedMessage?: string;
  regeneratePrompt?: string;
}

/**
 * Git hook types we support
 */
export type GitHookType = 'prepare-commit-msg' | 'commit-msg';

/**
 * Result from Git operations
 */
export interface GitOperationResult {
  success: boolean;
  message?: string;
  error?: string;
}

/**
 * Default configuration values
 */
export const DEFAULT_CONFIG: Config = {
  provider: 'anthropic',
  maxTokens: 1024,
  includeBody: true,
  subjectMaxLength: 72,
  bodyMaxLength: 500,
  autoCommit: false,
  suggestionsCount: 3,
  timeout: 30000,
};

/**
 * Commit type definitions with descriptions
 */
export const COMMIT_TYPES: CommitTypeInfo[] = [
  { type: 'feat', description: 'A new feature', emoji: '✨' },
  { type: 'fix', description: 'A bug fix', emoji: '🐛' },
  { type: 'docs', description: 'Documentation only changes', emoji: '📚' },
  { type: 'style', description: 'Code style changes (formatting, no logic change)', emoji: '💎' },
  { type: 'refactor', description: 'Code restructuring without behavior change', emoji: '♻️' },
  { type: 'test', description: 'Adding or updating tests', emoji: '🧪' },
  { type: 'chore', description: 'Build process, dependencies, tooling', emoji: '🔧' },
  { type: 'perf', description: 'Performance improvements', emoji: '⚡' },
  { type: 'ci', description: 'CI/CD configuration changes', emoji: '👷' },
  { type: 'build', description: 'Build system or external dependencies', emoji: '📦' },
  { type: 'revert', description: 'Reverting previous changes', emoji: '⏪' },
];
