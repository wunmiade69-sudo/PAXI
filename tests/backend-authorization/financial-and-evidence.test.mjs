import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ADMIN_ID, TARGET_ID, TEST_TOKEN, USER_ID, loadEdgeHandler, mockClient, request, sessionRow } from '../phase-a/helpers.mjs';

const OTHER_USER_ID = '55555555-5555-4555-8555-555555555555';
const EVIDENCE_REFERENCE = 'independent ownership evidence case synthetic-123';

function reviewBody(endpoint, action) {
  return endpoint === 'admin-review-bsc-deposit'
    ? { sessionToken: TEST_TOKEN, depositId: TARGET_ID, action, approvalEvidenceReference: `  ${EVIDENCE_REFERENCE}  `, rejectionReason: 'Synthetic rejection' }
    : { sessionToken: TEST_TOKEN, withdrawalId: TARGET_ID, action, txHash: 'synthetic-only-transaction-reference', rejectionReason: 'Synthetic rejection' };
}

function financialClient(permissions, owner = OTHER_USER_ID) {
  const rpcCalls = [];
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions') return { data: sessionRow(permissions), error: null };
    if (query.table === 'withdrawal_requests') return { data: { user_id: owner }, error: null };
    if (query.table === 'deposits') return { data: [], error: null };
    assert.equal(query.table, 'audit_logs');
    return { error: null };
  });
  client.rpc = async (name, args) => {
    rpcCalls.push({ name, args });
    return { data: { id: TARGET_ID }, error: null };
  };
  return { client, rpcCalls };
}

for (const [endpoint, actions] of [
  ['admin-review-bsc-deposit', ['approve', 'reject']],
  ['admin-review-withdrawal', ['approve', 'reject', 'complete']],
]) {
  for (const action of actions) {
    test(`${endpoint} ${action}: pool management or read access never grants financial review`, async () => {
      for (const permissions of [
        {},
        { treasury: { manage_pools: true } },
        { treasury: { view: true, manage_pools: true, approve_withdrawals: false } },
        { treasury: { view: true } },
        { reward_pools: { view: true, edit: true } },
      ]) {
        const { client, rpcCalls } = financialClient(permissions);
        const handler = await loadEdgeHandler(endpoint, client);
        const response = await handler(request(reviewBody(endpoint, action)));
        assert.equal(response.status, 403);
        assert.equal((await response.json()).code, 'permission_denied');
        assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions']);
        assert.deepEqual(rpcCalls, []);
      }
    });

    test(`${endpoint} ${action}: explicit approvers remain authorized without a separate view grant`, async () => {
      const { client, rpcCalls } = financialClient({ treasury: { approve_withdrawals: true, view: false, manage_pools: false } });
      const handler = await loadEdgeHandler(endpoint, client);
      const response = await handler(request({
        ...reviewBody(endpoint, action),
        adminUserId: OTHER_USER_ID, userId: OTHER_USER_ID, amount: 1000000,
      }));
      assert.equal(response.status, 200);
      assert.equal(rpcCalls.length, 1);
      const [{ name, args }] = rpcCalls;
      assert.equal(args.p_admin_user_id, USER_ID, 'reviewer must be the linked player ID, not an admin-row ID or body identity');
      assert.equal(args.p_action, action);
      assert.equal(args.amount, undefined, 'no browser-supplied amount is forwarded');
      if (endpoint === 'admin-review-bsc-deposit') {
        assert.equal(name, 'admin_review_bsc_deposit');
        assert.equal(args.p_deposit_id, TARGET_ID);
        assert.equal(args.p_approval_evidence_reference, action === 'approve' ? EVIDENCE_REFERENCE : null);
        assert.equal(args.p_rejection_reason, action === 'reject' ? 'Synthetic rejection' : null);
      } else {
        assert.equal(name, 'admin_review_withdrawal');
        assert.equal(args.p_withdrawal_id, TARGET_ID);
        assert.equal(args.p_tx_hash, 'synthetic-only-transaction-reference');
        const ownershipRead = client.calls.find(({ table }) => table === 'withdrawal_requests');
        assert.equal(ownershipRead.filters.id, TARGET_ID);
      }
      const audit = client.calls.find(({ table }) => table === 'audit_logs');
      assert.equal(audit.insert.actor_id, ADMIN_ID);
      assert.equal(audit.insert.entity_id, TARGET_ID);
    });
  }
}

test('all withdrawal review actions still reject self-review before RPC or audit', async () => {
  for (const action of ['approve', 'reject', 'complete']) {
    const { client, rpcCalls } = financialClient({ treasury: { approve_withdrawals: true } }, USER_ID);
    const handler = await loadEdgeHandler('admin-review-withdrawal', client);
    const response = await handler(request(reviewBody('admin-review-withdrawal', action)));
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'self_review_forbidden');
    assert.deepEqual(rpcCalls, []);
    assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions', 'withdrawal_requests']);
  }
});

test('deposit independent-review failures from the locked RPC are not treated as settlement success', async () => {
  const { client, rpcCalls } = financialClient({ treasury: { approve_withdrawals: true } });
  client.rpc = async (name, args) => {
    rpcCalls.push({ name, args });
    return { data: null, error: { message: 'a different authorized administrator must review this deposit' } };
  };
  const handler = await loadEdgeHandler('admin-review-bsc-deposit', client);
  const response = await handler(request(reviewBody('admin-review-bsc-deposit', 'approve')));
  assert.equal(response.status, 403);
  assert.equal((await response.json()).code, 'deposit_review_failed');
  assert.equal(rpcCalls[0].args.p_admin_user_id, USER_ID);
  assert.equal(client.calls.some(({ table }) => table === 'audit_logs'), false);
});

test('independent deposit evidence and withdrawal transaction-reference validation remain intact', async () => {
  for (const evidence of ['', 'too short', 'x'.repeat(501)]) {
    const { client, rpcCalls } = financialClient({ treasury: { approve_withdrawals: true } });
    const handler = await loadEdgeHandler('admin-review-bsc-deposit', client);
    const response = await handler(request({ ...reviewBody('admin-review-bsc-deposit', 'approve'), approvalEvidenceReference: evidence }));
    assert.equal(response.status, 400);
    assert.equal((await response.json()).code, 'missing_approval_evidence');
    assert.deepEqual(rpcCalls, []);
  }
  const { client, rpcCalls } = financialClient({ treasury: { approve_withdrawals: true } });
  const handler = await loadEdgeHandler('admin-review-withdrawal', client);
  const response = await handler(request({ ...reviewBody('admin-review-withdrawal', 'complete'), txHash: '  ' }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'missing_tx_hash');
  assert.deepEqual(rpcCalls, []);
});

test('the BSC queue permits treasury viewers or explicit approvers, never pool management alone', async () => {
  for (const [treasury, expectedStatus] of [
    [{ manage_pools: true }, 403],
    [{ view: false, manage_pools: true, approve_withdrawals: false }, 403],
    [{ view: true }, 200],
    [{ approve_withdrawals: true, view: false }, 200],
  ]) {
    const { client, rpcCalls } = financialClient({ treasury });
    const handler = await loadEdgeHandler('admin-list-bsc-deposits', client);
    const response = await handler(request({ sessionToken: TEST_TOKEN, reviewStatus: 'pending' }));
    assert.equal(response.status, expectedStatus);
    assert.deepEqual(rpcCalls, []);
    const reads = client.calls.filter(({ table }) => table === 'deposits');
    assert.equal(reads.length, expectedStatus === 200 ? 1 : 0);
    if (reads.length) {
      assert.deepEqual(reads[0].filters, { network: 'BSC', currency: 'usdt', review_status: 'pending' });
      assert.deepEqual(reads[0].steps.find(([method]) => method === 'limit'), ['limit', 200]);
    }
  }
});

function evidenceClient(permissions, evidence = []) {
  const rpcCalls = [];
  const signedUrls = [];
  const client = mockClient((query) => {
    if (query.table === 'admin_sessions') return { data: sessionRow(permissions), error: null };
    if (query.table === 'social_task_evidence') return { data: evidence, error: null };
    assert.equal(query.table, 'audit_logs');
    return { error: null };
  });
  client.rpc = async (name, args) => {
    rpcCalls.push({ name, args });
    return { data: { id: TARGET_ID, status: args.p_action }, error: null };
  };
  client.storage = {
    from(bucket) {
      return {
        async createSignedUrl(path, lifetime) {
          signedUrls.push({ bucket, path, lifetime });
          return { data: { signedUrl: 'https://evidence.invalid/synthetic-preview' }, error: null };
        },
      };
    },
  };
  return { client, rpcCalls, signedUrls };
}

test('settings privileges do not authorize evidence reads, signed previews, or review RPCs', async () => {
  for (const mode of ['list', 'review']) {
    for (const permissions of [
      { settings: { view: true, edit: true } },
      { settings: { view: true, edit: true }, tasks: { view: false, edit: false } },
      {},
    ]) {
      const { client, rpcCalls, signedUrls } = evidenceClient(permissions);
      const handler = await loadEdgeHandler('admin-social-task-evidence', client);
      const response = await handler(request({ sessionToken: TEST_TOKEN, mode, evidenceId: TARGET_ID, action: 'approved' }));
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, 'permission_denied');
      assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions']);
      assert.deepEqual(rpcCalls, []);
      assert.deepEqual(signedUrls, []);
    }
  }
});

test('tasks.view alone grants the evidence queue and previews but cannot review', async () => {
  const { client, rpcCalls, signedUrls } = evidenceClient(
    { tasks: { view: true, edit: false }, settings: { view: false, edit: false } },
    [{ id: TARGET_ID, storage_path: 'synthetic-only/evidence.png' }],
  );
  const handler = await loadEdgeHandler('admin-social-task-evidence', client);
  const listed = await handler(request({ sessionToken: TEST_TOKEN, mode: 'list' }));
  assert.equal(listed.status, 200);
  assert.equal((await listed.json()).evidence[0].previewUrl, 'https://evidence.invalid/synthetic-preview');
  assert.deepEqual(signedUrls, [{ bucket: 'paxi-task-evidence', path: 'synthetic-only/evidence.png', lifetime: 300 }]);
  const reviewed = await handler(request({ sessionToken: TEST_TOKEN, mode: 'review', evidenceId: TARGET_ID, action: 'approved' }));
  assert.equal(reviewed.status, 403);
  assert.deepEqual(rpcCalls, []);
  assert.equal(client.calls.some(({ table }) => table === 'audit_logs'), false);
});

test('evidence listing specifically requires tasks.view rather than inferring it from tasks.edit', async () => {
  const { client, rpcCalls, signedUrls } = evidenceClient({ tasks: { edit: true, view: false } });
  const handler = await loadEdgeHandler('admin-social-task-evidence', client);
  assert.equal((await handler(request({ sessionToken: TEST_TOKEN, mode: 'list' }))).status, 403);
  assert.deepEqual(client.calls.map(({ table }) => table), ['admin_sessions']);
  assert.deepEqual(rpcCalls, []);
  assert.deepEqual(signedUrls, []);
});

test('tasks.edit authorizes either review action with the session-linked reviewer and unchanged RPC contract', async () => {
  for (const action of ['approved', 'rejected']) {
    const { client, rpcCalls } = evidenceClient({ tasks: { edit: true }, settings: { edit: false } });
    const handler = await loadEdgeHandler('admin-social-task-evidence', client);
    const response = await handler(request({
      sessionToken: TEST_TOKEN, mode: 'review', evidenceId: TARGET_ID, action,
      reviewNote: '  Synthetic independent review  ', reviewerUserId: OTHER_USER_ID, amount: 1000000,
    }));
    assert.equal(response.status, 200);
    assert.equal(rpcCalls.length, 1);
    assert.equal(rpcCalls[0].name, 'admin_review_manual_social_evidence');
    assert.deepEqual({ ...rpcCalls[0].args }, {
      p_reviewer_user_id: USER_ID,
      p_evidence_id: TARGET_ID,
      p_action: action,
      p_review_note: 'Synthetic independent review',
    });
    const audit = client.calls.find(({ table }) => table === 'audit_logs');
    assert.equal(audit.insert.actor_id, ADMIN_ID);
    assert.equal(audit.insert.action, `social_task_evidence.${action}`);
  }
});

test('evidence rejection by the independent-review RPC cannot become a successful review or audit', async () => {
  const { client } = evidenceClient({ tasks: { edit: true } });
  client.rpc = async () => ({ data: null, error: { message: 'A different authorized administrator must review their own evidence' } });
  const handler = await loadEdgeHandler('admin-social-task-evidence', client);
  const response = await handler(request({ sessionToken: TEST_TOKEN, mode: 'review', evidenceId: TARGET_ID, action: 'approved' }));
  assert.equal(response.status, 400);
  assert.equal((await response.json()).code, 'review_failed');
  assert.equal(client.calls.some(({ table }) => table === 'audit_logs'), false);
});
