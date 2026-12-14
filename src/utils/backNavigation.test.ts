import test from 'node:test';
import assert from 'node:assert/strict';
import { createBackPressCoordinator } from './backNavigation';

test('createBackPressCoordinator walks back step-by-step before asking to exit', () => {
  const coordinator = createBackPressCoordinator(2400);
  const stack = ['home', 'friends', 'inbox', 'profile'];

  const stepBack = () => {
    if (stack.length > 1) {
      stack.pop();
      return true;
    }
    return false;
  };

  assert.equal(coordinator.handlePress({ now: 1000, tryStepBack: stepBack }), 'handled');
  assert.deepEqual(stack, ['home', 'friends', 'inbox']);

  assert.equal(coordinator.handlePress({ now: 1200, tryStepBack: stepBack }), 'handled');
  assert.deepEqual(stack, ['home', 'friends']);

  assert.equal(coordinator.handlePress({ now: 1400, tryStepBack: stepBack }), 'handled');
  assert.deepEqual(stack, ['home']);

  // First press at root asks confirmation instead of exiting immediately
  assert.equal(coordinator.handlePress({ now: 1600, tryStepBack: stepBack }), 'confirm_exit');

  // Waiting past window requires confirmation again
  assert.equal(coordinator.handlePress({ now: 5000, tryStepBack: stepBack }), 'confirm_exit');

  // Second press within window exits cleanly
  assert.equal(coordinator.handlePress({ now: 6000, tryStepBack: stepBack }), 'exit');
});
