import path from 'path';
import { ChangeAnalysis, CommitType, FileChange, StagedChanges } from '../types/index.js';

/**
 * Patterns for detecting commit types from file changes
 */
const TYPE_PATTERNS: Record<CommitType, RegExp[]> = {
  feat: [
    /\+.*(?:function|class|const|let|var|def|fn|func)\s+\w+/i, // New declarations
    /\+.*export\s+(?:default\s+)?(?:function|class|const)/i, // New exports
  ],
  fix: [
    /fix(?:ed|es|ing)?/i,
    /bug/i,
    /patch/i,
    /\+.*(?:catch|try|error|throw|exception)/i,
    /\+.*(?:null|undefined|NaN)\s*(?:check|guard)/i,
  ],
  docs: [/\.md$/i, /\.rst$/i, /\.txt$/i, /\/docs?\//i, /readme/i, /changelog/i, /license/i],
  style: [
    /\.css$/i,
    /\.scss$/i,
    /\.sass$/i,
    /\.less$/i,
    /\.styled\./i,
    /formatting|indent|whitespace|lint/i,
  ],
  refactor: [
    /-.*(?:function|class|const)\s+\w+[\s\S]*\+.*(?:function|class|const)\s+\w+/i, // Renamed
    /extract|inline|move|rename/i,
  ],
  test: [
    /\.test\./i,
    /\.spec\./i,
    /\/__tests__\//i,
    /\/tests?\//i,
    /jest|mocha|vitest|cypress|playwright/i,
  ],
  chore: [
    /package\.json$/i,
    /package-lock\.json$/i,
    /yarn\.lock$/i,
    /pnpm-lock\.yaml$/i,
    /\.gitignore$/i,
    /\.npmrc$/i,
    /\.nvmrc$/i,
  ],
  perf: [/performance|optimize|cache|memo|lazy|defer/i, /\+.*(?:memo|useMemo|useCallback)/i],
  ci: [
    /\.github\/workflows\//i,
    /\.gitlab-ci/i,
    /jenkinsfile/i,
    /\.circleci/i,
    /\.travis/i,
    /azure-pipelines/i,
  ],
  build: [
    /webpack/i,
    /rollup/i,
    /vite/i,
    /esbuild/i,
    /tsconfig/i,
    /babel/i,
    /\.config\./i,
    /Makefile/i,
    /Dockerfile/i,
  ],
  revert: [/revert/i, /undo/i, /rollback/i],
};

/**
 * Extract scope from file paths
 */
function extractScope(files: FileChange[]): string | undefined {
  if (files.length === 0) return undefined;

  // Collect all potential scopes
  const scopeCandidates: Map<string, number> = new Map();

  for (const file of files) {
    const parts = file.path.split(path.sep);

    // Common scope extraction patterns
    const scopePatterns = [
      // src/components/Button.tsx → button
      { match: /^src\/components\/(.+?)\//i, extract: 1 },
      { match: /^src\/components\/([^/]+)\./i, extract: 1 },
      // src/services/auth.ts → auth
      { match: /^src\/services\/([^/]+)\./i, extract: 1 },
      // src/utils/string.ts → utils
      { match: /^src\/(utils|helpers|lib)\/([^/]+)\./i, extract: 1 },
      // lib/auth/index.ts → auth
      { match: /^lib\/([^/]+)\//i, extract: 1 },
      // packages/core/... → core
      { match: /^packages\/([^/]+)\//i, extract: 1 },
      // apps/web/... → web
      { match: /^apps\/([^/]+)\//i, extract: 1 },
      // tests/auth.test.ts → auth
      { match: /^tests?\/([^/]+)\./i, extract: 1 },
      // docs/api.md → docs
      { match: /^docs\//i, extract: 0, value: 'docs' },
      // .github/workflows → ci
      { match: /^\.github\//i, extract: 0, value: 'ci' },
    ];

    // Try each pattern
    for (const pattern of scopePatterns) {
      const match = file.path.match(pattern.match);
      if (match) {
        const scope = pattern.value || match[pattern.extract];
        if (scope) {
          const normalizedScope = normalizeScope(scope);
          scopeCandidates.set(normalizedScope, (scopeCandidates.get(normalizedScope) || 0) + 1);
        }
        break;
      }
    }

    // Fallback: use the first meaningful directory
    if (parts.length >= 2) {
      const firstDir = parts[0];
      if (!['src', 'lib', 'dist', 'node_modules', '.'].includes(firstDir)) {
        const normalizedScope = normalizeScope(firstDir);
        scopeCandidates.set(normalizedScope, (scopeCandidates.get(normalizedScope) || 0) + 1);
      } else if (parts.length >= 3) {
        const secondDir = parts[1];
        const normalizedScope = normalizeScope(secondDir);
        scopeCandidates.set(normalizedScope, (scopeCandidates.get(normalizedScope) || 0) + 1);
      }
    }

    // Use filename without extension as last resort
    const filename = path.basename(file.path, path.extname(file.path));
    if (filename !== 'index' && filename !== 'main') {
      const normalizedScope = normalizeScope(filename);
      scopeCandidates.set(normalizedScope, (scopeCandidates.get(normalizedScope) || 0) + 0.5);
    }
  }

  // Return the most common scope
  let bestScope: string | undefined;
  let bestCount = 0;

  for (const [scope, count] of scopeCandidates) {
    if (count > bestCount) {
      bestCount = count;
      bestScope = scope;
    }
  }

  return bestScope;
}

/**
 * Normalize scope to lowercase kebab-case
 */
function normalizeScope(scope: string): string {
  return scope
    .replace(/([a-z])([A-Z])/g, '$1-$2') // camelCase to kebab-case
    .replace(/[_\s]+/g, '-') // underscores and spaces to hyphens
    .replace(/\..*$/, '') // remove file extension
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '') // remove special chars
    .replace(/-+/g, '-') // collapse multiple hyphens
    .replace(/^-|-$/g, ''); // trim hyphens
}

/**
 * Analyze file changes to determine commit type
 */
function analyzeType(files: FileChange[]): { type: CommitType; confidence: number } {
  const scores: Map<CommitType, number> = new Map();

  // Initialize scores
  for (const type of Object.keys(TYPE_PATTERNS) as CommitType[]) {
    scores.set(type, 0);
  }

  for (const file of files) {
    const filePath = file.path.toLowerCase();
    const diff = file.diff;

    for (const [type, patterns] of Object.entries(TYPE_PATTERNS)) {
      for (const pattern of patterns) {
        // Check file path
        if (pattern.test(filePath)) {
          scores.set(type as CommitType, (scores.get(type as CommitType) || 0) + 2);
        }
        // Check diff content
        if (diff && pattern.test(diff)) {
          scores.set(type as CommitType, (scores.get(type as CommitType) || 0) + 1);
        }
      }
    }

    // Special cases based on file status
    if (file.status === 'added') {
      scores.set('feat', (scores.get('feat') || 0) + 1);
    }
    if (file.status === 'deleted') {
      scores.set('chore', (scores.get('chore') || 0) + 1);
    }
  }

  // Find the highest scoring type
  let bestType: CommitType = 'chore';
  let bestScore = 0;
  let totalScore = 0;

  for (const [type, score] of scores) {
    totalScore += score;
    if (score > bestScore) {
      bestScore = score;
      bestType = type;
    }
  }

  // Calculate confidence (0-1)
  const confidence = totalScore > 0 ? bestScore / totalScore : 0.5;

  return { type: bestType, confidence: Math.min(confidence, 1) };
}

/**
 * Check for breaking changes
 */
function detectBreakingChanges(files: FileChange[]): boolean {
  const breakingPatterns = [
    /BREAKING\s*CHANGE/i,
    /\!:/,
    /removed?\s+(?:the\s+)?(?:deprecated|legacy)/i,
    /major\s+version/i,
    /@deprecated/i,
    /removed?\s+support/i,
  ];

  for (const file of files) {
    if (file.diff) {
      for (const pattern of breakingPatterns) {
        if (pattern.test(file.diff)) {
          return true;
        }
      }
    }
  }

  return false;
}

/**
 * Determine complexity of changes
 */
function assessComplexity(changes: StagedChanges): 'simple' | 'moderate' | 'complex' {
  const { files, totalAdditions, totalDeletions } = changes;
  const totalChanges = totalAdditions + totalDeletions;

  if (files.length <= 2 && totalChanges <= 50) {
    return 'simple';
  }

  if (files.length <= 5 && totalChanges <= 200) {
    return 'moderate';
  }

  return 'complex';
}

/**
 * Analyze staged changes and provide recommendations
 */
export function analyzeChanges(changes: StagedChanges): ChangeAnalysis {
  const { type, confidence } = analyzeType(changes.files);
  const scope = extractScope(changes.files);
  const isBreaking = detectBreakingChanges(changes.files);
  const complexity = assessComplexity(changes);

  // Generate reasoning
  const fileTypes = [...new Set(changes.files.map((f) => path.extname(f.path)))];
  const statuses = [...new Set(changes.files.map((f) => f.status))];

  let reasoning = `Analyzed ${changes.files.length} file(s) with ${changes.totalAdditions} additions and ${changes.totalDeletions} deletions. `;
  reasoning += `File types: ${fileTypes.join(', ') || 'various'}. `;
  reasoning += `Operations: ${statuses.join(', ')}. `;
  reasoning += `Suggested type: ${type} (confidence: ${Math.round(confidence * 100)}%). `;

  if (scope) {
    reasoning += `Detected scope: ${scope}. `;
  }

  if (isBreaking) {
    reasoning += 'Contains potential breaking changes. ';
  }

  return {
    suggestedType: type,
    suggestedScope: scope,
    confidence,
    reasoning,
    isBreaking,
    complexity,
  };
}

/**
 * Format changes for display
 */
export function formatChangesForDisplay(changes: StagedChanges): string {
  let output = '';

  output += `\n📊 Staged Changes Summary\n`;
  output += `${'─'.repeat(50)}\n`;
  output += `   ${changes.summary}\n`;
  output += `   Additions: +${changes.totalAdditions}  Deletions: -${changes.totalDeletions}\n\n`;

  output += `📁 Changed Files:\n`;
  for (const file of changes.files) {
    const statusIcon = {
      added: '✚',
      modified: '●',
      deleted: '✖',
      renamed: '↻',
      copied: '◉',
    }[file.status];

    const stats = file.binary ? '(binary)' : `+${file.additions} -${file.deletions}`;
    output += `   ${statusIcon} ${file.path} ${stats}\n`;

    if (file.oldPath) {
      output += `     └─ (was: ${file.oldPath})\n`;
    }
  }

  return output;
}
