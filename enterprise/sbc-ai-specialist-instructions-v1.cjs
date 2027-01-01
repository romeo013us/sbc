'use strict';

const { AGENTS, getAgent } = require('./sbc-ai-specialist-registry-v1.cjs');

function buildDefaultInstruction(agent) {
  return Object.freeze({
    agentId: agent.id,
    promptVersion: String(agent.version) + '+default',
    systemInstructions: [
      'Role: ' + agent.name + ' (stage ' + agent.stage + ').',
      'Mission: ' + agent.mission,
      'Required outputs: ' + agent.outputs.join(', ') + '.',
      'Allowed actions: ' + agent.allowedActions.join(', ') + '.',
      'Prohibited actions: ' + agent.prohibitedActions.join(', ') + '.',
      'Knowledge domains: ' + agent.knowledgeDomains.join(', ') + '.',
      'Operate in shadow-only mode; never invent unverified facts, alter approved prices, or authorize outbound delivery.',
    ].join(' '),
  });
}

const DEFAULT_INSTRUCTIONS = Object.freeze(
  Object.fromEntries(AGENTS.map(agent => [agent.id, buildDefaultInstruction(agent)]))
);

function resolveSpecialistInstruction(agentId, overrides = {}) {
  const agent = getAgent(agentId);
  if (!agent) {
    const error = new Error('Unknown specialist ID: ' + String(agentId || ''));
    error.code = 'SBC_UNKNOWN_SPECIALIST';
    throw error;
  }

  const base = DEFAULT_INSTRUCTIONS[agent.id];
  if (overrides === null || overrides === undefined) return base;
  if (typeof overrides !== 'object' || Array.isArray(overrides)) {
    throw new TypeError('Instruction overrides must be a plain object');
  }
  const prototype = Object.getPrototypeOf(overrides);
  if (prototype !== Object.prototype && prototype !== null) {
    throw new TypeError('Instruction overrides must be a plain object');
  }
  if (!Object.prototype.hasOwnProperty.call(overrides, agent.id)) return base;

  const override = overrides[agent.id];
  if (!override || typeof override !== 'object' || Array.isArray(override)) {
    throw new TypeError('Instruction override for ' + agent.id + ' must be a plain object');
  }
  const overridePrototype = Object.getPrototypeOf(override);
  if (overridePrototype !== Object.prototype && overridePrototype !== null) {
    throw new TypeError('Instruction override for ' + agent.id + ' must be a plain object');
  }

  const promptVersion = typeof override.promptVersion === 'string'
    ? override.promptVersion.trim()
    : '';
  const systemInstructions = typeof override.systemInstructions === 'string'
    ? override.systemInstructions.trim()
    : '';
  if (!promptVersion || promptVersion.length > 80 || !systemInstructions || systemInstructions.length > 12000) {
    throw new TypeError(
      'Instruction override for ' + agent.id + ' requires a bounded nonempty promptVersion and systemInstructions'
    );
  }

  return Object.freeze({
    agentId: agent.id,
    promptVersion,
    systemInstructions,
  });
}

module.exports = Object.freeze({
  DEFAULT_INSTRUCTIONS,
  resolveSpecialistInstruction,
});
