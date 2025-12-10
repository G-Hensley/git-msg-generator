import { CommitMessage, CommitType, COMMIT_TYPES } from '../types/index.js';

/**
 * Conventional commit message regex pattern
 */
export const CONVENTIONAL_COMMIT_REGEX =
  /^(?<type>feat|fix|docs|style|refactor|test|chore|perf|ci|build|revert)(?:\((?<scope>[^)]+)\))?(?<breaking>!)?: (?<subject>.+)$/;

/**
 * Validate a commit message follows conventional commits format
 */
export function isValidConventionalCommit(message: string): boolean {
  const firstLine = message.split('\n')[0];
  return CONVENTIONAL_COMMIT_REGEX.test(firstLine);
}

/**
 * Parse a conventional commit message
 */
export function parseConventionalCommit(message: string): CommitMessage | null {
  const lines = message.split('\n');
  const firstLine = lines[0];

  const match = firstLine.match(CONVENTIONAL_COMMIT_REGEX);
  if (!match || !match.groups) {
    return null;
  }

  const { type, scope, breaking, subject } = match.groups;

  // Extract body (everything after the first blank line)
  let body: string | undefined;
  const blankLineIndex = lines.findIndex((line, index) => index > 0 && line.trim() === '');
  if (blankLineIndex > 0 && blankLineIndex < lines.length - 1) {
    body = lines
      .slice(blankLineIndex + 1)
      .join('\n')
      .trim();
  }

  return {
    type: type as CommitType,
    scope,
    subject,
    body,
    breaking: breaking === '!',
    fullMessage: message,
  };
}

/**
 * Format a commit message according to conventional commits spec
 */
export function formatCommitMessage(message: Partial<CommitMessage>): string {
  const { type = 'chore', scope, subject = '', body, breaking } = message;

  let formatted = type;

  if (scope) {
    formatted += `(${scope})`;
  }

  if (breaking) {
    formatted += '!';
  }

  formatted += `: ${subject}`;

  if (body) {
    formatted += `\n\n${wrapText(body, 72)}`;
  }

  return formatted;
}

/**
 * Wrap text at a specified width
 */
export function wrapText(text: string, width: number): string {
  const lines: string[] = [];
  const paragraphs = text.split(/\n\n+/);

  for (const paragraph of paragraphs) {
    // Preserve existing line breaks within a paragraph
    const existingLines = paragraph.split('\n');

    for (const line of existingLines) {
      if (line.length <= width) {
        lines.push(line);
      } else {
        // Word wrap long lines
        const words = line.split(' ');
        let currentLine = '';

        for (const word of words) {
          if (currentLine.length === 0) {
            currentLine = word;
          } else if (currentLine.length + 1 + word.length <= width) {
            currentLine += ' ' + word;
          } else {
            lines.push(currentLine);
            currentLine = word;
          }
        }

        if (currentLine) {
          lines.push(currentLine);
        }
      }
    }

    lines.push(''); // Add blank line between paragraphs
  }

  // Remove trailing blank line
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }

  return lines.join('\n');
}

/**
 * Truncate text to a maximum length
 */
export function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return text.substring(0, maxLength - 3) + '...';
}

/**
 * Ensure subject follows conventional commits style
 */
export function normalizeSubject(subject: string, maxLength: number = 72): string {
  let normalized = subject.trim();

  // Remove leading capital letter (use lowercase)
  normalized = normalized.charAt(0).toLowerCase() + normalized.slice(1);

  // Remove trailing period
  normalized = normalized.replace(/\.$/, '');

  // Truncate if too long
  if (normalized.length > maxLength) {
    normalized = truncateText(normalized, maxLength);
  }

  return normalized;
}

/**
 * Get commit type info
 */
export function getCommitTypeInfo(type: CommitType) {
  return COMMIT_TYPES.find((t) => t.type === type);
}

/**
 * Validate commit type
 */
export function isValidCommitType(type: string): type is CommitType {
  return COMMIT_TYPES.some((t) => t.type === type);
}

/**
 * Format a commit message for display with colors
 */
export function formatMessageForDisplay(
  message: CommitMessage,
  index: number,
  colorFn: {
    type: (s: string) => string;
    scope: (s: string) => string;
    subject: (s: string) => string;
    body: (s: string) => string;
    number: (s: string) => string;
  }
): string {
  let output = '';

  // Format header
  const typeInfo = getCommitTypeInfo(message.type);
  const emoji = typeInfo?.emoji || '📝';

  output += `${colorFn.number(`[${index}]`)} ${emoji} `;
  output += colorFn.type(message.type);

  if (message.scope) {
    output += colorFn.scope(`(${message.scope})`);
  }

  if (message.breaking) {
    output += colorFn.type('!');
  }

  output += ': ';
  output += colorFn.subject(message.subject);
  output += '\n';

  // Format body preview if present
  if (message.body) {
    const bodyPreview = message.body.split('\n')[0];
    const truncated = truncateText(bodyPreview, 60);
    output += `    ${colorFn.body(truncated)}\n`;
  }

  return output;
}

/**
 * Generate a complete commit message with optional body
 */
export function buildCommitMessage(
  type: CommitType,
  scope: string | undefined,
  subject: string,
  body?: string,
  breaking?: boolean
): CommitMessage {
  let fullMessage = type;

  if (scope) {
    fullMessage += `(${scope})`;
  }

  if (breaking) {
    fullMessage += '!';
  }

  fullMessage += `: ${normalizeSubject(subject)}`;

  if (body) {
    fullMessage += `\n\n${wrapText(body, 72)}`;
  }

  if (breaking && !body?.includes('BREAKING CHANGE')) {
    fullMessage += '\n\nBREAKING CHANGE: This commit introduces breaking changes.';
  }

  return {
    type,
    scope,
    subject: normalizeSubject(subject),
    body,
    breaking: breaking || false,
    fullMessage,
  };
}

/**
 * Suggest commit type based on keywords in the message
 */
export function suggestTypeFromMessage(message: string): CommitType {
  const lowerMessage = message.toLowerCase();

  const typeKeywords: Record<CommitType, string[]> = {
    feat: ['add', 'new', 'feature', 'implement', 'introduce'],
    fix: ['fix', 'bug', 'patch', 'resolve', 'correct', 'repair'],
    docs: ['doc', 'documentation', 'readme', 'comment', 'typo'],
    style: ['style', 'format', 'indent', 'whitespace', 'lint', 'prettier'],
    refactor: ['refactor', 'restructure', 'reorganize', 'clean', 'simplify'],
    test: ['test', 'spec', 'coverage', 'assert'],
    chore: ['chore', 'update', 'upgrade', 'bump', 'deps', 'dependency'],
    perf: ['perf', 'performance', 'optimize', 'speed', 'fast'],
    ci: ['ci', 'pipeline', 'workflow', 'travis', 'jenkins', 'github action'],
    build: ['build', 'webpack', 'rollup', 'compile', 'bundle'],
    revert: ['revert', 'undo', 'rollback'],
  };

  for (const [type, keywords] of Object.entries(typeKeywords)) {
    for (const keyword of keywords) {
      if (lowerMessage.includes(keyword)) {
        return type as CommitType;
      }
    }
  }

  return 'chore';
}
