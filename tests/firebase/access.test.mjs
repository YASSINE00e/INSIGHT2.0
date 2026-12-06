import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, doc, getDoc, getDocs, query, setDoc, where } from 'firebase/firestore';
import { getBytes, getMetadata, ref, uploadBytes } from 'firebase/storage';

const projectId = 'demo-insight';
const storageBucket = `gs://${projectId}.appspot.com`;
const original = 'clients/client-a/documents/receipt/original';
let env;
const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const file = (uid) => ref((uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).storage(storageBucket), original);

before(async () => {
  env = await initializeTestEnvironment({ projectId,
    firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync('firestore.rules', 'utf8') },
    storage: { host: '127.0.0.1', port: 9199, rules: readFileSync('storage.rules', 'utf8') } });
  await env.withSecurityRulesDisabled(async (context) => {
    const admin = context.firestore();
    for (const [id, role] of [['client-a', 'client'], ['client-b', 'client'], ['accountant-a', 'accountant'], ['accountant-b', 'accountant']]) {
      await setDoc(doc(admin, 'users', id), { id, role });
    }
    const records = {
      'links/client-a': { clientId: 'client-a', accountantId: 'accountant-a', active: true },
      'links/client-b': { clientId: 'client-b', accountantId: 'accountant-b', active: false },
      'clients/client-a/transactions/draft': { source: 'sms' },
      'clients/client-a/documents/receipt': { type: 'image' },
      'clients/client-a/submissions/current': { accountantId: 'accountant-a', status: 'sent' },
      'clients/client-a/submissions/old': { accountantId: 'accountant-b', status: 'approved' },
      'clients/client-b/submissions/current': { accountantId: 'accountant-b', status: 'sent' },
      'clients/client-a/summaries/published': { accountantId: 'accountant-a', text: 'Review complete.' },
      'users/client-a/notifications/event': { recipientId: 'client-a' },
      'linkKeys/client-a/versions/1': { ciphertext: 'fixture' },
      'pushTokens/test-device': { recipientId: 'client-a', token: 'fixture' },
    };
    for (const [path, data] of Object.entries(records)) await setDoc(doc(admin, path), data);
    await uploadBytes(ref(context.storage(storageBucket), original), Uint8Array.of(1, 2, 3));
  });
});

after(async () => { await env?.cleanup(); });

test('private captures, notifications and keys follow the ownership boundary', async () => {
  const draft = 'clients/client-a/transactions/draft';
  const event = 'users/client-a/notifications/event';
  await assertSucceeds(getDoc(doc(db('client-a'), draft)));
  await assertSucceeds(getDoc(doc(db('client-a'), 'clients/client-a/documents/receipt')));
  await assertSucceeds(getDoc(doc(db('client-a'), event)));
  for (const uid of ['client-b', 'accountant-a', undefined]) await assertFails(getDoc(doc(db(uid), draft)));
  await assertFails(getDoc(doc(db('accountant-a'), event)));
  await assertFails(getDoc(doc(db('accountant-a'), 'linkKeys/client-a/versions/1')));
  await assertFails(getDoc(doc(db('client-a'), 'pushTokens/test-device')));
  await assertFails(setDoc(doc(db('client-a'), event), { readAt: new Date(0) }));
  await assertFails(setDoc(doc(db('client-a'), draft), { status: 'approved' }));
  await assertFails(setDoc(doc(db('client-a'), 'users/client-a'), { role: 'accountant' }));
  await assertFails(setDoc(doc(db('client-a'), 'links/client-a'), { accountantId: 'accountant-b', active: true }));
});

test('accountant queries are scoped to active links and assigned revisions', async () => {
  const accountant = db('accountant-a');
  const submissions = collection(accountant, 'clients/client-a/submissions');
  const links = await assertSucceeds(getDocs(query(collection(accountant, 'links'),
    where('accountantId', '==', 'accountant-a'), where('active', '==', true))));
  assert.deepEqual(links.docs.map((row) => row.id), ['client-a']);
  const visible = await assertSucceeds(getDocs(query(submissions, where('accountantId', '==', 'accountant-a'))));
  assert.deepEqual(visible.docs.map((row) => row.id), ['current']);
  await assertFails(getDocs(submissions));
  await assertFails(getDocs(collection(accountant, 'links')));
  await assertFails(getDoc(doc(db('accountant-b'), 'clients/client-a/submissions/old')));
  await assertFails(getDoc(doc(db('accountant-b'), 'clients/client-b/submissions/current')));
  await assertFails(getDoc(doc(db('client-b'), 'clients/client-a/summaries/published')));
  await assertSucceeds(getDoc(doc(accountant, 'clients/client-a/summaries/published')));
  await assertSucceeds(getDoc(doc(db('client-a'), 'clients/client-a/summaries/published')));
});

test('only the owner can download originals, and direct uploads are denied', async () => {
  const bytes = await assertSucceeds(getBytes(file('client-a')));
  assert.deepEqual([...new Uint8Array(bytes)], [1, 2, 3]);
  for (const uid of ['client-b', 'accountant-a', undefined]) await assertFails(getMetadata(file(uid)));
  await assertFails(uploadBytes(file('client-a'), Uint8Array.of(4)));
});
