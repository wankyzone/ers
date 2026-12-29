import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import express from 'express';
import axios from 'axios';

process.env.SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'sec-002-synthetic-test-key';

const [{ default: supabase }, { default: errandsRouter }] = await Promise.all([
  import('../supabase.js'),
  import('../routes/errands.js'),
]);

const calls = {
  provider: [],
  database: [],
};
const financialState = {
  wallets: [{ user_id: 'synthetic-runner', available_balance: 100 }],
  transactions: [],
  recipients: [],
};

const originalAxiosPost = axios.post;
const originalAxiosGet = axios.get;
const originalSupabaseFrom = supabase.from;
const originalSupabaseRpc = supabase.rpc;
const hadGlobalDb = Object.hasOwn(globalThis, 'db');
const originalGlobalDb = globalThis.db;
const hadGlobalPaystack = Object.hasOwn(globalThis, 'paystack');
const originalGlobalPaystack = globalThis.paystack;

const blockedProviderCall = (...args) => {
  calls.provider.push(args);
  throw new Error('Blocked provider call in SEC-002 test.');
};
const blockedDatabaseCall = (...args) => {
  calls.database.push(args);
  financialState.wallets[0].available_balance -= 1;
  financialState.transactions.push({ unexpected: true });
  financialState.recipients.push({ unexpected: true });
  throw new Error('Blocked database call in SEC-002 test.');
};

axios.post = blockedProviderCall;
axios.get = blockedProviderCall;
supabase.from = blockedDatabaseCall;
supabase.rpc = blockedDatabaseCall;
globalThis.db = new Proxy({}, {
  get(_target, table) {
    return new Proxy({}, {
      get(_tableTarget, operation) {
        return (...args) => blockedDatabaseCall(table, operation, ...args);
      },
    });
  },
});
globalThis.paystack = {
  transfer: (...args) => {
    calls.provider.push(['transfer', ...args]);
    throw new Error('Blocked legacy provider call in SEC-002 test.');
  },
};

const app = express();
app.use(express.json());
app.use('/errands', errandsRouter);
app.use('/api/errands', errandsRouter);

let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve, reject) => {
    server.once('listening', resolve);
    server.once('error', reject);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server?.listening) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  axios.post = originalAxiosPost;
  axios.get = originalAxiosGet;
  supabase.from = originalSupabaseFrom;
  supabase.rpc = originalSupabaseRpc;

  if (hadGlobalDb) globalThis.db = originalGlobalDb;
  else delete globalThis.db;
  if (hadGlobalPaystack) globalThis.paystack = originalGlobalPaystack;
  else delete globalThis.paystack;
});

function resetGuardsAndState() {
  calls.provider.length = 0;
  calls.database.length = 0;
  financialState.wallets[0].available_balance = 100;
  financialState.transactions.length = 0;
  financialState.recipients.length = 0;
}

test('all withdrawal and recipient aliases fail closed without side effects', async () => {
  const routes = [
    {
      path: '/errands/paystack/withdraw',
      message: 'Withdrawals are temporarily unavailable.',
    },
    {
      path: '/api/errands/paystack/withdraw',
      message: 'Withdrawals are temporarily unavailable.',
    },
    {
      path: '/errands/withdraw',
      message: 'Withdrawals are temporarily unavailable.',
    },
    {
      path: '/api/errands/withdraw',
      message: 'Withdrawals are temporarily unavailable.',
    },
    {
      path: '/errands/paystack/create-recipient',
      message: 'Recipient creation is temporarily unavailable.',
    },
    {
      path: '/api/errands/paystack/create-recipient',
      message: 'Recipient creation is temporarily unavailable.',
    },
  ];
  const requestVariations = [
    {
      headers: {
        'x-runner-id': 'synthetic-runner',
        'x-user-id': 'synthetic-runner',
        authorization: 'Bearer synthetic-only-token',
      },
    },
    {
      headers: {
        'content-type': 'application/json',
        'x-runner-id': 'synthetic-runner',
        'x-user-id': 'synthetic-runner',
        authorization: 'Bearer synthetic-only-token',
      },
      body: JSON.stringify({
        amount: 50,
        recipient_code: 'synthetic-recipient',
        account_number: '0000000000',
        bank_code: '000',
        name: 'Synthetic Recipient',
      }),
    },
  ];

  for (const route of routes) {
    for (const variation of requestVariations) {
      resetGuardsAndState();
      const stateBeforeRequest = structuredClone(financialState);
      const response = await fetch(`${baseUrl}${route.path}`, {
        method: 'POST',
        ...variation,
      });

      assert.equal(response.status, 503, route.path);
      assert.deepEqual(await response.json(), {
        success: false,
        message: route.message,
      });
      assert.deepEqual(calls.provider, [], `${route.path} provider calls`);
      assert.deepEqual(calls.database, [], `${route.path} database calls`);
      assert.deepEqual(financialState, stateBeforeRequest, `${route.path} state`);
    }
  }
});

test('provider and database guards fail immediately when deliberately exercised', async () => {
  resetGuardsAndState();
  const stateBeforeGuard = structuredClone(financialState);

  assert.throws(
    () => axios.post('https://paystack.invalid/transfer'),
    /Blocked provider call/,
  );
  assert.throws(
    () => axios.get('https://paystack.invalid/bank/resolve'),
    /Blocked provider call/,
  );
  assert.throws(() => supabase.from('wallets'), /Blocked database call/);
  assert.throws(() => supabase.rpc('synthetic-financial-rpc'), /Blocked database call/);
  assert.throws(
    () => globalThis.db.user.update('synthetic-runner', {}),
    /Blocked database call/,
  );
  assert.throws(
    () => globalThis.paystack.transfer({ amount: 50 }),
    /Blocked legacy provider call/,
  );

  assert.equal(calls.provider.length, 3);
  assert.equal(calls.database.length, 3);
  assert.notDeepEqual(financialState, stateBeforeGuard);
});
