import test from 'node:test';
import assert from 'node:assert/strict';
import { parseErrandCreationInput } from '../utils/errandCreation.js';

const validInput = {
  title: '  Grocery pickup  ',
  description: '  Pick up groceries  ',
  pickup_location: '  12 Main Street  ',
  delivery_location: '  9 Oak Avenue  ',
  additional_instructions: '  Call on arrival  ',
  price: 2500,
};

test('parses and normalizes a complete freeform errand request', () => {
  assert.deepEqual(parseErrandCreationInput(validInput), {
    ok: true,
    data: {
      title: 'Grocery pickup',
      description: 'Pick up groceries',
      pickup_location: '12 Main Street',
      delivery_location: '9 Oak Avenue',
      additional_instructions: 'Call on arrival',
      price: 2500,
    },
  });
});

test('accepts omitted optional instructions as null', () => {
  const { additional_instructions: _, ...input } = validInput;
  const result = parseErrandCreationInput(input);

  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.data.additional_instructions, null);
});

test('rejects missing locations, non-text instructions, and invalid prices', () => {
  assert.equal(
    parseErrandCreationInput({ ...validInput, pickup_location: '  ' }).ok,
    false,
  );
  assert.equal(
    parseErrandCreationInput({ ...validInput, additional_instructions: 42 }).ok,
    false,
  );
  for (const price of [0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1, '2500']) {
    assert.equal(parseErrandCreationInput({ ...validInput, price }).ok, false);
  }
});
