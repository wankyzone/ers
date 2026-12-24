import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canAccessRunnerTab,
  getRunnerApplicationPresentation,
} from './runnerApplicationState.ts';

function status(applicationStatus, runner = false, rejectionReason) {
  return {
    status: applicationStatus,
    capabilities: { customer: true, runner },
    ...(rejectionReason ? { rejection_reason: rejectionReason } : {}),
  };
}

test('Profile prompt and Runner tab are customer-only before approval', () => {
  const notApplied = getRunnerApplicationPresentation(status('not_applied'));
  const pending = getRunnerApplicationPresentation(status('pending'));
  const rejected = getRunnerApplicationPresentation(
    status('rejected', false, 'Identity mismatch')
  );

  assert.equal(notApplied.title, 'Become an ERS Runner');
  assert.equal(notApplied.actionLabel, 'Apply to become a Runner');
  assert.match(pending.message, /awaiting admin review/i);
  assert.equal(pending.actionLabel, undefined);
  assert.match(rejected.message, /Identity mismatch/);
  assert.equal(rejected.actionLabel, undefined);
  assert.equal(canAccessRunnerTab(status('not_applied')), false);
  assert.equal(canAccessRunnerTab(status('pending')), false);
  assert.equal(canAccessRunnerTab(status('rejected')), false);
});

test('approved Runner access requires the server-provided capability and preserves Customer access', () => {
  const approved = status('approved', true);
  const unprovisioned = status('approved', false);

  assert.equal(canAccessRunnerTab(approved), true);
  assert.match(getRunnerApplicationPresentation(approved).message, /customer account remains active/i);
  assert.equal(canAccessRunnerTab(unprovisioned), false);
  assert.match(getRunnerApplicationPresentation(unprovisioned).message, /not available yet/i);
});

test('pending application offers document recovery only when no documents are attached', () => {
  const missingDocuments = status('pending', false);
  missingDocuments.has_documents = false;
  const existingDocuments = status('pending', false);
  existingDocuments.has_documents = true;

  assert.equal(
    getRunnerApplicationPresentation(missingDocuments).actionLabel,
    'Resume document upload'
  );
  assert.match(
    getRunnerApplicationPresentation(missingDocuments).message,
    /resume document upload/i
  );
  assert.equal(
    getRunnerApplicationPresentation(existingDocuments).actionLabel,
    undefined
  );
  assert.match(
    getRunnerApplicationPresentation(existingDocuments).message,
    /awaiting admin review/i
  );
});
