import assert from 'node:assert/strict';
import test from 'node:test';

import { validateRunnerKycDraft } from './runnerKycValidation.ts';

const validDraft = {
  full_name: 'Alex Runner',
  phone: '+234 801 234 5678',
  bvn: '12345678901',
  nin: '10987654321',
  account_number: '0123456789',
  account_name: 'Alex Runner',
};

test('accepts a complete Runner KYC draft', () => {
  assert.equal(validateRunnerKycDraft(validDraft), null);
});

test('requires exact NIN, BVN, and account number formats', () => {
  assert.match(validateRunnerKycDraft({ ...validDraft, nin: '12345' }), /NIN/);
  assert.match(validateRunnerKycDraft({ ...validDraft, bvn: '1234567890' }), /BVN/);
  assert.match(
    validateRunnerKycDraft({ ...validDraft, account_number: '123456789' }),
    /Account number/,
  );
});
