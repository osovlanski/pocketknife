/**
 * Problems Agent Manifest
 */

import type { AgentMetadata } from '../types';

export const problemsManifest: AgentMetadata = {
  id: 'problems',
  name: 'Problems Agent',
  description: 'Practice coding problems from LeetCode and other platforms',
  icon: '🧩',
  color: '#F97316',
  agentType: 'simple',
  keywords: ['#code', '#leetcode', '#algorithm', '#problem', '#coding'],
  capabilities: [
    {
      action: 'search',
      description: 'Get a coding problem to practice',
      parameters: [
        { name: 'query', type: 'string', required: true, description: 'Problem title or topic to search' },
        { name: 'difficulty', type: 'string', required: false, description: 'Difficulty (easy, medium, hard)' },
        { name: 'source', type: 'string', required: false, description: 'Problem source, such as leetcode or codeforces' }
      ],
      examples: ['Give me a medium difficulty algorithm problem', 'Practice dynamic programming']
    }
  ]
};
