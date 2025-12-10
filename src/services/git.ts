import simpleGit, { SimpleGit, DiffResult, StatusResult } from 'simple-git';
import path from 'path';
import fs from 'fs';
import os from 'os';
import {
  FileChange,
  FileStatus,
  StagedChanges,
  GitOperationResult,
  GitHookType,
} from '../types/index.js';

/**
 * Git service for interacting with Git repositories
 */
export class GitService {
  private git: SimpleGit;
  private repoPath: string;

  constructor(repoPath?: string) {
    this.repoPath = repoPath || process.cwd();
    this.git = simpleGit(this.repoPath);
  }

  /**
   * Check if current directory is a Git repository
   */
  async isGitRepo(): Promise<boolean> {
    try {
      await this.git.revparse(['--git-dir']);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Get the root directory of the Git repository
   */
  async getRepoRoot(): Promise<string> {
    const root = await this.git.revparse(['--show-toplevel']);
    return root.trim();
  }

  /**
   * Get the .git directory path
   */
  async getGitDir(): Promise<string> {
    const gitDir = await this.git.revparse(['--git-dir']);
    return path.resolve(this.repoPath, gitDir.trim());
  }

  /**
   * Check if there are staged changes
   */
  async hasStagedChanges(): Promise<boolean> {
    const status = await this.git.status();
    return status.staged.length > 0;
  }

  /**
   * Get repository status
   */
  async getStatus(): Promise<StatusResult> {
    return this.git.status();
  }

  /**
   * Get staged changes with full diff information
   */
  async getStagedChanges(): Promise<StagedChanges> {
    const status = await this.git.status();
    const files: FileChange[] = [];
    let totalAdditions = 0;
    let totalDeletions = 0;

    // Get diff summary for stats
    const diffSummary: DiffResult = await this.git.diffSummary(['--staged']);

    // Get detailed diff for each staged file
    for (const file of status.staged) {
      let fileDiff = '';
      let additions = 0;
      let deletions = 0;
      let binary = false;
      let fileStatus: FileStatus = 'modified';

      // Determine file status
      if (status.created.includes(file)) {
        fileStatus = 'added';
      } else if (status.deleted.includes(file)) {
        fileStatus = 'deleted';
      } else if (status.renamed.some((r) => r.to === file)) {
        fileStatus = 'renamed';
      }

      // Find file in diff summary for stats
      const fileSummary = diffSummary.files.find(
        (f) => f.file === file || (f as { file: string }).file === file
      );

      if (fileSummary) {
        binary = fileSummary.binary;
        if (!binary && 'insertions' in fileSummary && 'deletions' in fileSummary) {
          additions = fileSummary.insertions as number;
          deletions = fileSummary.deletions as number;
        }
      }

      // Get the actual diff content
      try {
        if (fileStatus === 'added') {
          // For new files, diff against empty tree
          fileDiff = await this.git.diff(['--staged', '--', file]);
        } else if (fileStatus === 'deleted') {
          fileDiff = await this.git.diff(['--staged', '--', file]);
        } else {
          fileDiff = await this.git.diff(['--staged', '--', file]);
        }
      } catch {
        fileDiff = `[Unable to get diff for ${file}]`;
      }

      // Limit diff size to avoid token limits
      const maxDiffLength = 3000;
      if (fileDiff.length > maxDiffLength) {
        fileDiff = fileDiff.substring(0, maxDiffLength) + '\n... [diff truncated]';
      }

      const change: FileChange = {
        path: file,
        status: fileStatus,
        additions,
        deletions,
        diff: fileDiff,
        binary,
      };

      // Handle renamed files
      const renamedFile = status.renamed.find((r) => r.to === file);
      if (renamedFile) {
        change.oldPath = renamedFile.from;
      }

      files.push(change);
      totalAdditions += additions;
      totalDeletions += deletions;
    }

    // Generate summary
    const summary = this.generateSummary(files);

    return {
      files,
      totalAdditions,
      totalDeletions,
      summary,
    };
  }

  /**
   * Generate a human-readable summary of changes
   */
  private generateSummary(files: FileChange[]): string {
    const added = files.filter((f) => f.status === 'added').length;
    const modified = files.filter((f) => f.status === 'modified').length;
    const deleted = files.filter((f) => f.status === 'deleted').length;
    const renamed = files.filter((f) => f.status === 'renamed').length;

    const parts: string[] = [];
    if (added > 0) parts.push(`${added} added`);
    if (modified > 0) parts.push(`${modified} modified`);
    if (deleted > 0) parts.push(`${deleted} deleted`);
    if (renamed > 0) parts.push(`${renamed} renamed`);

    return `${files.length} file(s) changed: ${parts.join(', ')}`;
  }

  /**
   * Create a commit with the given message
   */
  async commit(message: string): Promise<GitOperationResult> {
    try {
      const result = await this.git.commit(message);
      return {
        success: true,
        message: `Committed: ${result.commit} (${result.summary.changes} changes)`,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error during commit',
      };
    }
  }

  /**
   * Check if we're in a merge state
   */
  async isInMergeState(): Promise<boolean> {
    try {
      const gitDir = await this.getGitDir();
      const mergeHeadPath = path.join(gitDir, 'MERGE_HEAD');
      return fs.existsSync(mergeHeadPath);
    } catch {
      return false;
    }
  }

  /**
   * Get the current branch name
   */
  async getCurrentBranch(): Promise<string> {
    const branch = await this.git.revparse(['--abbrev-ref', 'HEAD']);
    return branch.trim();
  }

  /**
   * Check if the git hooks directory exists
   */
  async getHooksDir(): Promise<string> {
    const gitDir = await this.getGitDir();
    return path.join(gitDir, 'hooks');
  }

  /**
   * Install a git hook
   */
  async installHook(hookType: GitHookType): Promise<GitOperationResult> {
    try {
      const hooksDir = await this.getHooksDir();

      // Ensure hooks directory exists
      if (!fs.existsSync(hooksDir)) {
        fs.mkdirSync(hooksDir, { recursive: true });
      }

      const hookPath = path.join(hooksDir, hookType);
      const hookContent = this.generateHookScript(hookType);

      // Backup existing hook if it exists
      if (fs.existsSync(hookPath)) {
        const backupPath = `${hookPath}.backup.${Date.now()}`;
        fs.renameSync(hookPath, backupPath);
      }

      // Write the new hook
      fs.writeFileSync(hookPath, hookContent, { mode: 0o755 });

      return {
        success: true,
        message: `Successfully installed ${hookType} hook`,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to install hook',
      };
    }
  }

  /**
   * Uninstall a git hook
   */
  async uninstallHook(hookType: GitHookType): Promise<GitOperationResult> {
    try {
      const hooksDir = await this.getHooksDir();
      const hookPath = path.join(hooksDir, hookType);

      if (!fs.existsSync(hookPath)) {
        return {
          success: true,
          message: `Hook ${hookType} does not exist`,
        };
      }

      // Check if it's our hook
      const content = fs.readFileSync(hookPath, 'utf-8');
      if (!content.includes('gitmsg')) {
        return {
          success: false,
          error: `Hook ${hookType} was not installed by gitmsg`,
        };
      }

      fs.unlinkSync(hookPath);

      // Restore backup if exists
      const backupPattern = new RegExp(`^${hookType}\\.backup\\.(\\d+)$`);
      const backups = fs
        .readdirSync(hooksDir)
        .filter((f) => backupPattern.test(f))
        .sort()
        .reverse();

      if (backups.length > 0) {
        const latestBackup = path.join(hooksDir, backups[0]);
        fs.renameSync(latestBackup, hookPath);
      }

      return {
        success: true,
        message: `Successfully uninstalled ${hookType} hook`,
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to uninstall hook',
      };
    }
  }

  /**
   * Generate hook script content
   */
  private generateHookScript(hookType: GitHookType): string {
    const shebang = '#!/bin/sh';
    const header = `# Git hook installed by gitmsg
# ${new Date().toISOString()}
`;

    if (hookType === 'prepare-commit-msg') {
      return `${shebang}
${header}
# Skip if message already provided (amend, merge, etc.)
if [ "$2" = "message" ] || [ "$2" = "merge" ] || [ "$2" = "squash" ]; then
  exit 0
fi

# Skip if GITMSG_SKIP is set
if [ -n "$GITMSG_SKIP" ]; then
  exit 0
fi

# Run gitmsg in non-interactive mode for hooks
COMMIT_MSG_FILE="$1"
GITMSG_HOOK=1 gitmsg --hook "$COMMIT_MSG_FILE"
`;
    }

    // Default: commit-msg hook
    return `${shebang}
${header}
# Validate commit message format
COMMIT_MSG_FILE="$1"
COMMIT_MSG=$(cat "$COMMIT_MSG_FILE")

# Skip if GITMSG_SKIP is set
if [ -n "$GITMSG_SKIP" ]; then
  exit 0
fi

# Basic conventional commit validation
if ! echo "$COMMIT_MSG" | grep -qE "^(feat|fix|docs|style|refactor|test|chore|perf|ci|build|revert)(\\(.+\\))?: .+"; then
  echo "Error: Commit message does not follow Conventional Commits format"
  echo "Expected: type(scope): subject"
  echo "Example: feat(auth): add login functionality"
  exit 1
fi

exit 0
`;
  }

  /**
   * Get recent commit messages for style reference
   */
  async getRecentCommits(count: number = 10): Promise<string[]> {
    try {
      const log = await this.git.log({ maxCount: count, format: { message: '%s' } });
      return log.all.map((commit) => commit.message);
    } catch {
      return [];
    }
  }

  /**
   * Check if we have a .gitmessage template
   */
  async getCommitTemplate(): Promise<string | null> {
    try {
      // Check git config for template
      const templatePath = await this.git.raw(['config', '--get', 'commit.template']);
      if (templatePath) {
        const resolvedPath = templatePath.trim().replace(/^~/, os.homedir());
        if (fs.existsSync(resolvedPath)) {
          return fs.readFileSync(resolvedPath, 'utf-8');
        }
      }
    } catch {
      // No template configured
    }
    return null;
  }
}

// Singleton instance
let gitServiceInstance: GitService | null = null;

export function getGitService(repoPath?: string): GitService {
  if (!gitServiceInstance || repoPath) {
    gitServiceInstance = new GitService(repoPath);
  }
  return gitServiceInstance;
}
