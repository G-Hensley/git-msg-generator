# gitmsg

AI-powered conventional commit message generator for Git. Analyzes your staged changes and generates meaningful, well-formatted commit messages following the [Conventional Commits](https://www.conventionalcommits.org/) specification.

## Features

- **AI-Powered Analysis**: Uses Claude (Anthropic) or GPT (OpenAI) to understand your code changes
- **Conventional Commits**: Generates properly formatted commit messages with types, scopes, and descriptions
- **Interactive Selection**: Choose from multiple suggestions, edit, or regenerate with custom instructions
- **Smart Detection**: Automatically detects commit type and scope from file changes
- **Git Hook Integration**: Optional automatic message generation on `git commit`
- **Cross-Platform**: Works on Windows, macOS, and Linux
- **Configurable**: Customize behavior with local or global config files

## Installation

```bash
# Install globally with npm
npm install -g gitmsg

# Or with yarn
yarn global add gitmsg

# Or with pnpm
pnpm add -g gitmsg
```

## Quick Start

1. **Set up your API key**:
   ```bash
   # Option 1: Environment variable (recommended)
   export ANTHROPIC_API_KEY="your-key-here"
   # Or for OpenAI
   export OPENAI_API_KEY="your-key-here"

   # Option 2: Configuration file
   gitmsg config --set anthropicApiKey=your-key-here --global
   ```

2. **Stage your changes**:
   ```bash
   git add .
   ```

3. **Generate and commit**:
   ```bash
   gitmsg
   ```

## Usage

### Basic Commands

```bash
# Generate commit message and commit
gitmsg

# Preview suggestions without committing
gitmsg --preview

# Dry run - generate but don't commit
gitmsg --dry-run

# Force a specific commit type
gitmsg --type feat

# Force a specific scope
gitmsg --scope api

# Generate more suggestions
gitmsg --count 5
```

### Git Hook Integration

```bash
# Install prepare-commit-msg hook
gitmsg install-hook

# Check hook status
gitmsg install-hook --status

# Uninstall hook
gitmsg install-hook --uninstall

# Skip hook for a single commit
GITMSG_SKIP=1 git commit -m "your message"
```

### Configuration

```bash
# Show current configuration
gitmsg config --show

# Interactive configuration
gitmsg config

# Initialize config file
gitmsg config --init
gitmsg config --init --global

# Set specific values
gitmsg config --set provider=anthropic
gitmsg config --set suggestionsCount=5 --global
```

### Help Commands

```bash
# Show all available commit types
gitmsg types

# Show commit message examples
gitmsg examples

# General help
gitmsg --help
```

## Conventional Commits

This tool follows the [Conventional Commits](https://www.conventionalcommits.org/) specification:

```
<type>(<scope>): <subject>

<body>

<footer>
```

### Commit Types

| Type | Description | Example |
|------|-------------|---------|
| `feat` | New feature | `feat(auth): add OAuth2 login` |
| `fix` | Bug fix | `fix(api): prevent null pointer` |
| `docs` | Documentation | `docs(readme): update install guide` |
| `style` | Code style (formatting) | `style(button): fix indentation` |
| `refactor` | Code restructuring | `refactor(core): extract validation` |
| `test` | Adding/updating tests | `test(auth): add login tests` |
| `chore` | Maintenance | `chore(deps): update packages` |
| `perf` | Performance | `perf(api): add query caching` |
| `ci` | CI/CD changes | `ci(github): add release workflow` |
| `build` | Build system | `build(webpack): optimize config` |
| `revert` | Reverting changes | `revert(api): undo rate limiting` |

### Scope Detection

Scopes are automatically detected from file paths:

- `src/components/Button.tsx` → `button`
- `src/services/auth.ts` → `auth`
- `tests/api.test.ts` → `api`
- `docs/README.md` → `docs`
- `.github/workflows/` → `ci`

## Configuration

### Config File Locations

- **Global**: `~/.gitmsg.json`
- **Local**: `./.gitmsg.json` (in project root)

Local config overrides global config.

### Config Options

```json
{
  "provider": "anthropic",
  "model": "claude-sonnet-4-20250514",
  "suggestionsCount": 3,
  "includeBody": true,
  "subjectMaxLength": 72,
  "bodyMaxLength": 500,
  "autoCommit": false,
  "customScopes": ["api", "web", "core"]
}
```

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `provider` | `"anthropic"` \| `"openai"` | `"anthropic"` | AI provider to use |
| `anthropicApiKey` | `string` | - | Anthropic API key |
| `openaiApiKey` | `string` | - | OpenAI API key |
| `model` | `string` | Provider default | AI model to use |
| `suggestionsCount` | `number` | `3` | Number of suggestions (1-10) |
| `includeBody` | `boolean` | `true` | Include commit body |
| `subjectMaxLength` | `number` | `72` | Max subject line length |
| `bodyMaxLength` | `number` | `500` | Max body length |
| `autoCommit` | `boolean` | `false` | Auto-commit without confirmation |
| `customScopes` | `string[]` | `[]` | Custom scope suggestions |

### Environment Variables

| Variable | Description |
|----------|-------------|
| `ANTHROPIC_API_KEY` | Anthropic API key |
| `OPENAI_API_KEY` | OpenAI API key |
| `GITMSG_MODEL` | Override AI model |
| `GITMSG_SKIP` | Skip git hooks when set |

## Examples

### Interactive Session

```
$ gitmsg

📊 Staged Changes Summary
──────────────────────────────────────────────────
   3 file(s) changed: 2 modified, 1 added
   Additions: +45  Deletions: -12

📁 Changed Files:
   ● src/services/auth.ts +30 -10
   ● src/types/user.ts +5 -2
   ✚ src/utils/validation.ts +10 -0

✔ Generated 3 commit message options

Generated Commit Messages:
────────────────────────────────────────────────────────────

[1] ✨ feat(auth): add email validation to user registration
    Implements RFC 5322 compliant email validation...

[2] ✨ feat(auth): implement user input validation

[3] 🔧 chore(auth): add validation utilities

────────────────────────────────────────────────────────────
? Select a commit message: (Use arrow keys)
❯ 1. feat(auth): add email validation to user registration
  2. feat(auth): implement user input validation
  3. chore(auth): add validation utilities
  ──────────────
  e. Edit selected message
  r. Regenerate with different prompt
  m. Write message manually
  c. Cancel
```

### With Options

```bash
# Force feature type with specific scope
gitmsg --type feat --scope api

# Generate 5 options in preview mode
gitmsg --preview --count 5

# Dry run with verbose output
gitmsg --dry-run --verbose
```

## Troubleshooting

### No staged changes found

Make sure you've staged your changes:
```bash
git add <files>
# or
git add -A
```

### API key not configured

Set your API key:
```bash
export ANTHROPIC_API_KEY="your-key"
# or
gitmsg config --set anthropicApiKey=your-key --global
```

### Hook not triggering

Check hook installation:
```bash
gitmsg install-hook --status
```

Reinstall if needed:
```bash
gitmsg install-hook --uninstall
gitmsg install-hook
```

## Development

```bash
# Clone the repository
git clone https://github.com/yourusername/gitmsg.git
cd gitmsg

# Install dependencies
npm install

# Build
npm run build

# Run locally
node dist/index.js

# Link for global testing
npm link
```

## License

MIT

## Contributing

Contributions are welcome! Please feel free to submit a Pull Request.
