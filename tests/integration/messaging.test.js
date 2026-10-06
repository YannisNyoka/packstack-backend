import request from 'supertest';
import { connectTestDB, disconnectTestDB, clearDatabase, buildTestApp } from '../helpers/testApp.js';
import { createTenantWithOwner, seedTenantData } from '../helpers/factories.js';

let app;

beforeAll(async () => {
  await connectTestDB();
  app = buildTestApp();
});

afterAll(async () => {
  await disconnectTestDB();
});

const slug = 'messaging-salon';

async function signUpCustomer(seed) {
  const res = await request(app).post(`/api/t/${slug}/account/auth/signup`).send({
    phone: seed.customer.phone,
    name: seed.customer.name,
    email: 'alice@example.com',
    password: 'a-strong-password',
  });
  return res.body.accessToken;
}

describe('In-app messaging', () => {
  let tenant;
  let accessToken;
  let seed;

  beforeEach(async () => {
    await clearDatabase();
    ({ tenant, accessToken } = await createTenantWithOwner(app, { slug, displayName: 'Messaging Salon' }));
    seed = await seedTenantData(tenant._id);
  });

  function authed(req) {
    return req.set('Authorization', `Bearer ${accessToken}`);
  }

  it('staff starts a conversation, customer sees it and replies, unread flags flip correctly', async () => {
    const customerToken = await signUpCustomer(seed);

    const startRes = await authed(request(app).post(`/api/t/${slug}/conversations`)).send({
      customerId: String(seed.customer._id),
      body: 'Hi Alice, just confirming your appointment tomorrow!',
    });
    expect(startRes.status).toBe(201);
    expect(startRes.body.conversation.customerUnread).toBe(true);

    const myMsgsRes = await request(app).get(`/api/t/${slug}/account/messages`).set('Authorization', `Bearer ${customerToken}`);
    expect(myMsgsRes.status).toBe(200);
    expect(myMsgsRes.body.messages).toHaveLength(1);
    expect(myMsgsRes.body.messages[0]).toMatchObject({ senderType: 'staff', body: 'Hi Alice, just confirming your appointment tomorrow!' });
    // Reading it via GET marks customerUnread false as a side effect.
    expect(myMsgsRes.body.conversation.customerUnread).toBe(false);

    const replyRes = await request(app)
      .post(`/api/t/${slug}/account/messages`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ body: "Thanks, see you then!" });
    expect(replyRes.status).toBe(201);
    expect(replyRes.body.conversation.staffUnread).toBe(true);

    const unreadRes = await authed(request(app).get(`/api/t/${slug}/conversations/unread-count`));
    expect(unreadRes.body.count).toBe(1);

    const conversationId = String(startRes.body.conversation._id);
    const staffViewRes = await authed(request(app).get(`/api/t/${slug}/conversations/${conversationId}/messages`));
    expect(staffViewRes.status).toBe(200);
    expect(staffViewRes.body.messages).toHaveLength(2);
    expect(staffViewRes.body.messages[1]).toMatchObject({ senderType: 'customer', body: 'Thanks, see you then!' });
    // Opening it marks staffUnread false.
    expect(staffViewRes.body.conversation.staffUnread).toBe(false);

    const unreadAfterRes = await authed(request(app).get(`/api/t/${slug}/conversations/unread-count`));
    expect(unreadAfterRes.body.count).toBe(0);
  });

  it('a customer with no account cannot reach messaging', async () => {
    const res = await request(app).get(`/api/t/${slug}/account/messages`);
    expect(res.status).toBe(401);
  });

  it('customer messaging first (no prior staff message) creates the conversation and notifies staff', async () => {
    const customerToken = await signUpCustomer(seed);

    const res = await request(app)
      .post(`/api/t/${slug}/account/messages`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ body: 'Do you have any openings this weekend?' });
    expect(res.status).toBe(201);

    const listRes = await authed(request(app).get(`/api/t/${slug}/conversations`));
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(1);
    expect(listRes.body[0].lastMessagePreview).toBe('Do you have any openings this weekend?');
  });

  it("a different tenant's staff can't see or reach this tenant's conversations", async () => {
    const customerToken = await signUpCustomer(seed);
    await request(app)
      .post(`/api/t/${slug}/account/messages`)
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ body: 'A message only tenant A should see' });

    const otherSlug = 'messaging-salon-other';
    const { accessToken: otherAccessToken } = await createTenantWithOwner(app, { slug: otherSlug, displayName: 'Other Salon', ownerEmail: 'owner-other@example.com' });

    const listRes = await request(app).get(`/api/t/${otherSlug}/conversations`).set('Authorization', `Bearer ${otherAccessToken}`);
    expect(listRes.status).toBe(200);
    expect(listRes.body).toHaveLength(0);

    const crossTenantRes = await request(app).get(`/api/t/${slug}/conversations`).set('Authorization', `Bearer ${otherAccessToken}`);
    expect(crossTenantRes.status).toBe(403);
    expect(crossTenantRes.body.error.code).toBe('TENANT_MISMATCH');
  });

  it('rejects an unauthenticated staff request', async () => {
    const res = await request(app).get(`/api/t/${slug}/conversations`);
    expect(res.status).toBe(401);
  });
});
