/**
 * Travel Agent Manifest
 */

import type { AgentMetadata } from '../types';

export const travelManifest: AgentMetadata = {
  id: 'travel',
  name: 'Travel Agent',
  description: 'Search flights, hotels, and plan trips with AI-generated itineraries',
  icon: '✈️',
  color: '#0EA5E9',
  agentType: 'deep',
  keywords: ['#travel', '#flight', '#hotel', '#trip', '#vacation', '#booking'],
  capabilities: [
    {
      action: 'search',
      description: 'Search for flights between cities',
      parameters: [
        { name: 'generatePlan', type: 'boolean', required: false, description: 'Generate an itinerary with search results' },
        { name: 'searchRequest', type: 'object', required: true, description: 'Trip request: origin, destinations[], departureDate, passengers and travelClass' }
      ],
      examples: ['Find flights from Tel Aviv to Barcelona', 'Search for flights to New York next week']
    },
    {
      action: 'generate-plan',
      description: 'Create an AI-generated trip itinerary',
      parameters: [
        { name: 'searchRequest', type: 'object', required: true, description: 'Trip request with origin, destinations[] and departureDate' }
      ],
      examples: ['Plan a 5-day trip to Rome', 'Create an itinerary for Tokyo focusing on food and culture']
    }
  ]
};
