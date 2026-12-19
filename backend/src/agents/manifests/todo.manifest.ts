/**
 * ToDo Agent Manifest
 */

import type { AgentMetadata } from '../types';

export const todoManifest: AgentMetadata = {
  id: 'todo',
  name: 'ToDo Agent',
  description: 'Manage tasks, reminders, and integrate with Google Calendar',
  icon: '✅',
  color: '#F59E0B',
  agentType: 'simple',
  keywords: ['#todo', '#task', '#reminder', '#deadline', '#checklist'],
  capabilities: [
    {
      action: 'get-tasks',
      description: 'Get all tasks/todos',
      parameters: [
        { name: 'filters', type: 'object', required: false, description: 'Optional status and category filters' }
      ],
      examples: ['Show my tasks', 'What do I need to do today?']
    },
    {
      action: 'create-task',
      description: 'Create a new task',
      parameters: [
        { name: 'taskData', type: 'object', required: true, description: 'Task with title, optional description, dueDate and priority' }
      ],
      examples: ['Add a task to call the dentist', 'Remind me to buy groceries tomorrow']
    },
    {
      action: 'complete-task',
      description: 'Mark a task as completed',
      parameters: [
        { name: 'taskId', type: 'string', required: true, description: 'Task ID to complete' }
      ],
      examples: ['Mark the dentist task as done']
    }
  ]
};
