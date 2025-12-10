import Anthropic from '@anthropic-ai/sdk';
import OpenAI from 'openai';
import {
  AIGenerationResult,
  AIProvider,
  CommitMessage,
  CommitType,
  Config,
  StagedChanges,
  COMMIT_TYPES,
} from '../types/index.js';
import { getConfig } from '../utils/config.js';

/**
 * Generate the system prompt for commit message generation
 */
function getSystemPrompt(): string {
  return `You are an expert at writing clear, concise git commit messages following the Conventional Commits specification.

Your task is to analyze staged git changes and generate appropriate commit messages.

## Conventional Commits Format:
<type>(<scope>): <subject>

<body>

## Types:
${COMMIT_TYPES.map((t) => `- ${t.type}: ${t.description}`).join('\n')}

## Rules:
1. Subject line must be 72 characters or less
2. Use imperative mood ("add" not "added" or "adds")
3. Don't capitalize the first letter of subject
4. No period at the end of subject
5. Scope should be derived from file paths or affected area
6. Body should explain WHAT and WHY (not HOW)
7. Wrap body at 72 characters
8. Include breaking changes with "BREAKING CHANGE:" in body if applicable

## Examples:
feat(auth): add OAuth2 login support
fix(api): prevent null pointer in user validation
docs(readme): update installation instructions
refactor(core): extract validation logic into utility

## Output Format:
Return ONLY a JSON array of commit message objects. No explanation, no markdown.
Each object must have: type, scope (optional), subject, body (optional), breaking (boolean)

Example output:
[
  {"type": "feat", "scope": "auth", "subject": "add password reset functionality", "body": "Implements email-based password reset flow with secure tokens.\\n\\nIncludes rate limiting to prevent abuse.", "breaking": false},
  {"type": "feat", "scope": "auth", "subject": "implement password reset feature", "breaking": false}
]`;
}

/**
 * Generate the user prompt with the staged changes
 */
function getUserPrompt(
  changes: StagedChanges,
  options: { type?: CommitType; scope?: string; count?: number }
): string {
  const count = options.count || 3;

  let prompt = `Analyze these staged git changes and generate ${count} commit message options.

## Staged Changes Summary:
${changes.summary}
Total: +${changes.totalAdditions} -${changes.totalDeletions}

## Changed Files:
${changes.files.map((f) => `- ${f.status.toUpperCase()}: ${f.path}${f.binary ? ' (binary)' : ''}`).join('\n')}

## Diffs:
`;

  for (const file of changes.files) {
    if (!file.binary && file.diff) {
      prompt += `\n### ${file.path}\n\`\`\`diff\n${file.diff}\n\`\`\`\n`;
    }
  }

  if (options.type) {
    prompt += `\n## Constraint: Use type "${options.type}" for all suggestions.`;
  }

  if (options.scope) {
    prompt += `\n## Constraint: Use scope "${options.scope}" for all suggestions.`;
  }

  prompt += `\n\nGenerate ${count} different commit message options, ranging from concise to detailed. Return ONLY the JSON array.`;

  return prompt;
}

/**
 * Parse the AI response into structured commit messages
 */
function parseAIResponse(response: string): CommitMessage[] {
  try {
    // Try to extract JSON from the response
    let jsonStr = response.trim();

    // Handle markdown code blocks
    const jsonMatch = response.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1].trim();
    }

    // Find JSON array in the response
    const arrayMatch = jsonStr.match(/\[[\s\S]*\]/);
    if (arrayMatch) {
      jsonStr = arrayMatch[0];
    }

    const parsed = JSON.parse(jsonStr);

    if (!Array.isArray(parsed)) {
      throw new Error('Response is not an array');
    }

    return parsed.map((item: Record<string, unknown>) => {
      const type = (item.type as CommitType) || 'chore';
      const scope = item.scope as string | undefined;
      const subject = (item.subject as string) || 'update code';
      const body = item.body as string | undefined;
      const breaking = Boolean(item.breaking);

      // Build full message
      let fullMessage = `${type}`;
      if (scope) {
        fullMessage += `(${scope})`;
      }
      fullMessage += `: ${subject}`;

      if (body) {
        fullMessage += `\n\n${body}`;
      }

      if (breaking && body && !body.includes('BREAKING CHANGE')) {
        fullMessage += '\n\nBREAKING CHANGE: This is a breaking change.';
      }

      return {
        type,
        scope,
        subject,
        body,
        breaking,
        fullMessage,
      };
    });
  } catch (error) {
    console.error('Failed to parse AI response:', error);
    // Return a fallback message
    return [
      {
        type: 'chore',
        subject: 'update code',
        fullMessage: 'chore: update code',
        breaking: false,
      },
    ];
  }
}

/**
 * AI Service for generating commit messages
 */
export class AIService {
  private config: Config;
  private anthropicClient?: Anthropic;
  private openaiClient?: OpenAI;

  constructor(config?: Partial<Config>) {
    this.config = { ...getConfig(), ...config };
    this.initializeClients();
  }

  /**
   * Initialize AI provider clients
   */
  private initializeClients(): void {
    // Anthropic client
    const anthropicKey = this.config.anthropicApiKey || process.env.ANTHROPIC_API_KEY;
    if (anthropicKey) {
      this.anthropicClient = new Anthropic({ apiKey: anthropicKey });
    }

    // OpenAI client
    const openaiKey = this.config.openaiApiKey || process.env.OPENAI_API_KEY;
    if (openaiKey) {
      this.openaiClient = new OpenAI({ apiKey: openaiKey });
    }
  }

  /**
   * Check if AI is configured
   */
  isConfigured(): boolean {
    return !!(this.anthropicClient || this.openaiClient);
  }

  /**
   * Get the available provider
   */
  getProvider(): AIProvider | null {
    if (this.config.provider === 'anthropic' && this.anthropicClient) {
      return 'anthropic';
    }
    if (this.config.provider === 'openai' && this.openaiClient) {
      return 'openai';
    }
    // Fallback to any available
    if (this.anthropicClient) return 'anthropic';
    if (this.openaiClient) return 'openai';
    return null;
  }

  /**
   * Generate commit messages using AI
   */
  async generateMessages(
    changes: StagedChanges,
    options: { type?: CommitType; scope?: string; count?: number } = {}
  ): Promise<AIGenerationResult> {
    const provider = this.getProvider();

    if (!provider) {
      throw new Error(
        'No AI provider configured. Set ANTHROPIC_API_KEY or OPENAI_API_KEY environment variable.'
      );
    }

    const systemPrompt = getSystemPrompt();
    const userPrompt = getUserPrompt(changes, options);

    if (provider === 'anthropic') {
      return this.generateWithAnthropic(systemPrompt, userPrompt);
    } else {
      return this.generateWithOpenAI(systemPrompt, userPrompt);
    }
  }

  /**
   * Generate using Anthropic Claude
   */
  private async generateWithAnthropic(
    systemPrompt: string,
    userPrompt: string
  ): Promise<AIGenerationResult> {
    if (!this.anthropicClient) {
      throw new Error('Anthropic client not initialized');
    }

    const model = this.config.model || 'claude-sonnet-4-20250514';

    const response = await this.anthropicClient.messages.create({
      model,
      max_tokens: this.config.maxTokens || 1024,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    });

    const textContent = response.content.find((c) => c.type === 'text');
    const text = textContent && 'text' in textContent ? textContent.text : '';

    const messages = parseAIResponse(text);

    return {
      messages,
      tokensUsed: response.usage.input_tokens + response.usage.output_tokens,
      model,
    };
  }

  /**
   * Generate using OpenAI
   */
  private async generateWithOpenAI(
    systemPrompt: string,
    userPrompt: string
  ): Promise<AIGenerationResult> {
    if (!this.openaiClient) {
      throw new Error('OpenAI client not initialized');
    }

    const model = this.config.model || 'gpt-4o';

    const response = await this.openaiClient.chat.completions.create({
      model,
      max_tokens: this.config.maxTokens || 1024,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPrompt },
      ],
    });

    const text = response.choices[0]?.message?.content || '';
    const messages = parseAIResponse(text);

    return {
      messages,
      tokensUsed: response.usage?.total_tokens,
      model,
    };
  }

  /**
   * Regenerate with custom instructions
   */
  async regenerateWithInstructions(
    changes: StagedChanges,
    instructions: string,
    previousMessages: CommitMessage[]
  ): Promise<AIGenerationResult> {
    const provider = this.getProvider();

    if (!provider) {
      throw new Error('No AI provider configured');
    }

    const systemPrompt = getSystemPrompt();
    let userPrompt = getUserPrompt(changes, { count: 3 });

    // Add context about previous attempts and new instructions
    userPrompt += `\n\n## Previous suggestions (that weren't quite right):
${previousMessages.map((m) => `- "${m.fullMessage}"`).join('\n')}

## Additional instructions from user:
${instructions}

Generate new commit message options based on the user's feedback.`;

    if (provider === 'anthropic') {
      return this.generateWithAnthropic(systemPrompt, userPrompt);
    } else {
      return this.generateWithOpenAI(systemPrompt, userPrompt);
    }
  }
}

// Singleton instance
let aiServiceInstance: AIService | null = null;

export function getAIService(config?: Partial<Config>): AIService {
  if (!aiServiceInstance || config) {
    aiServiceInstance = new AIService(config);
  }
  return aiServiceInstance;
}
