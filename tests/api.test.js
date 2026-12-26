const request = require('supertest');

process.env.NODE_ENV = 'test';
process.env.TEST_DB_PATH = ':memory:';

const { createApp } = require('../server/app');
const { closeDb, queryOne, execute } = require('../server/config/db');
const { seedDatabase } = require('../server/utils/seed');
const { runEscalationCheck } = require('../server/jobs/escalationJob');

let app;

beforeAll(async () => {
  await seedDatabase({ closeAfter: false });
  app = createApp();
});

afterAll(() => {
  closeDb();
});

describe('Auth API', () => {
  test('registers a new student with college email & roll number, sets httpOnly cookie, and hides password_hash', async () => {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/register').send({
      fullName: 'Meera Krishnan',
      email: 'meera.k@crestview.edu',
      rollNumber: 'CIT2026CS077',
      password: 'Password123'
    });

    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.email).toBe('meera.k@crestview.edu');
    expect(res.body.data.user.role).toBe('student');
    expect(res.body.data.user.password_hash).toBeUndefined();
    expect(res.headers['set-cookie'].join(';')).toContain('HttpOnly');

    const meRes = await agent.get('/api/v1/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.roll_number).toBe('CIT2026CS077');
  });

  test('allows faculty registration for a department but does not allow admin self-registration', async () => {
    const facultyRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Faculty Member',
      email: 'faculty.member@crestview.edu',
      role: 'faculty',
      departmentId: 1,
      password: 'Password123'
    });

    expect(facultyRes.status).toBe(201);
    expect(facultyRes.body.data.user.role).toBe('faculty');
    expect(facultyRes.body.data.user.department_id).toBe(1);
    expect(facultyRes.body.data.user.roll_number).toBeNull();

    const adminRes = await request(app).post('/api/v1/auth/register').send({
      fullName: 'Unapproved Admin',
      email: 'unapproved.admin@crestview.edu',
      role: 'admin',
      password: 'Password123'
    });
    expect(adminRes.status).toBe(400);
    expect(adminRes.body.success).toBe(false);
  });

  test('rejects invalid credentials and protects private routes', async () => {
    const badLogin = await request(app).post('/api/v1/auth/login').send({
      email: 'aarav.sharma@crestview.edu',
      password: 'WrongPassword'
    });
    expect(badLogin.status).toBe(401);
    expect(badLogin.body.success).toBe(false);

    const unauth = await request(app).get('/api/v1/complaints');
    expect(unauth.status).toBe(401);
  });

  test('enforces RBAC so student cannot access admin endpoints', async () => {
    const studentAgent = request.agent(app);
    await studentAgent.post('/api/v1/auth/login').send({
      email: 'aarav.sharma@crestview.edu',
      password: 'Student@123'
    });

    const adminRes = await studentAgent.get('/api/v1/admin/users');
    expect(adminRes.status).toBe(403);
    expect(adminRes.body.error.code).toBe('FORBIDDEN');
  });
});

describe('VoiceBox Complaint API', () => {
  test('submits an identified complaint, tracks publicly without author exposure, and lets faculty resolve & student confirm', async () => {
    const studentAgent = request.agent(app);
    await studentAgent.post('/api/v1/auth/login').send({
      email: 'aarav.sharma@crestview.edu',
      password: 'Student@123'
    });

    const submitRes = await studentAgent.post('/api/v1/complaints').send({
      topic: 'Infrastructure',
      urgency: 'High',
      description: 'Projector HDMI cable in Classroom C-201 has loose pins and disconnects continuously.',
      isAnonymous: false
    });

    expect(submitRes.status).toBe(201);
    const created = submitRes.body.data.complaint;
    expect(created.trackingId).toMatch(/^VB-\d{4,5}$/);
    expect(created.isAnonymous).toBe(false);

    // Public track endpoint must NEVER expose author identity
    const trackRes = await request(app).get(`/api/v1/complaints/track/${created.trackingId}`);
    expect(trackRes.status).toBe(200);
    expect(trackRes.body.data.complaint.author).toBeNull();
    expect(trackRes.body.data.timeline.length).toBeGreaterThanOrEqual(1);

    // Faculty from Infrastructure dept updates status to Resolved
    const facultyAgent = request.agent(app);
    await facultyAgent.post('/api/v1/auth/login').send({
      email: 'rajesh.infra@crestview.edu',
      password: 'Faculty@123'
    });

    const updateRes = await facultyAgent.patch(`/api/v1/complaints/${created.id}/status`).send({
      status: 'Resolved',
      comment: 'Replaced HDMI cable and tested with laptop.',
      expectedResolutionDate: '2026-12-15'
    });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.complaint.status).toBe('Resolved');

    // Student confirms resolution -> Closed
    const confirmRes = await studentAgent.patch(`/api/v1/complaints/${created.id}/resolution`).send({
      action: 'confirm',
      reason: 'Works smoothly now!'
    });
    expect(confirmRes.status).toBe(200);
    expect(confirmRes.body.data.complaint.status).toBe('Closed');
  });

  test('anonymous complaints NEVER store author_id in DB and NEVER expose author in admin or student APIs', async () => {
    const studentAgent = request.agent(app);
    await studentAgent.post('/api/v1/auth/login').send({
      email: 'priya.nair@crestview.edu',
      password: 'Student@123'
    });

    const submitRes = await studentAgent.post('/api/v1/complaints').send({
      topic: 'Safety and conduct',
      urgency: 'High',
      description: 'Side gate security barrier was left unattended late Tuesday evening.',
      isAnonymous: true
    });

    expect(submitRes.status).toBe(201);
    const created = submitRes.body.data.complaint;
    expect(created.isAnonymous).toBe(true);
    expect(created.author).toBeNull();

    // Verify directly in SQLite row that author_id is NULL
    const rawRow = queryOne('SELECT author_id, is_anonymous FROM complaints WHERE id = ?', [created.id]);
    expect(rawRow.is_anonymous).toBe(1);
    expect(rawRow.author_id).toBeNull();

    // Verify Admin view also gets author: null
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({
      email: 'admin@crestview.edu',
      password: 'Admin@123'
    });

    const adminDetail = await adminAgent.get(`/api/v1/complaints/${created.id}`);
    expect(adminDetail.status).toBe(200);
    expect(adminDetail.body.data.complaint.author).toBeNull();

    // Verify student dashboard does NOT list anonymous complaints under personal history
    const studentList = await studentAgent.get('/api/v1/complaints');
    const foundAnon = studentList.body.data.items.find((c) => c.id === created.id);
    expect(foundAnon).toBeUndefined();
  });

  test('auto-escalation job escalates unresolved complaints older than 7 days and CSV export works for Admin', async () => {
    const adminAgent = request.agent(app);
    await adminAgent.post('/api/v1/auth/login').send({
      email: 'admin@crestview.edu',
      password: 'Admin@123'
    });

    // Insert a 10-day-old unresolved complaint
    execute(
      `INSERT INTO complaints (tracking_id, topic, urgency, description, is_anonymous, status, created_at)
       VALUES ('VB-9991', 'Transport', 'Medium', 'Shuttle GPS tracker offline for 10 days', 1, 'Received', datetime('now', '-10 days'))`
    );

    const escalated = await runEscalationCheck();
    expect(escalated.some((c) => c.trackingId === 'VB-9991')).toBe(true);

    const csvRes = await adminAgent.get('/api/v1/complaints/export/csv');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain('VB-9991');
  });
});

describe('Campus Modules API', () => {
  test('keeps lost-and-found details private, supports private keyword matches, and gives faculty a review list', async () => {
    const unsignedPost = await request(app).post('/api/v1/lost-found').send({});
    expect(unsignedPost.status).toBe(401);

    const foundPoster = request.agent(app);
    await foundPoster.post('/api/v1/auth/login').send({
      email: 'aarav.sharma@crestview.edu',
      password: 'Student@123'
    });

    const lostReporter = request.agent(app);
    await lostReporter.post('/api/v1/auth/login').send({
      email: 'priya.nair@crestview.edu',
      password: 'Student@123'
    });

    const otherStudent = request.agent(app);
    await otherStudent.post('/api/v1/auth/login').send({
      email: 'rohan.verma@crestview.edu',
      password: 'Student@123'
    });

    const faculty = request.agent(app);
    await faculty.post('/api/v1/auth/login').send({
      email: 'rajesh.infra@crestview.edu',
      password: 'Faculty@123'
    });

    const admin = request.agent(app);
    await admin.post('/api/v1/auth/login').send({
      email: 'admin@crestview.edu',
      password: 'Admin@123'
    });

    const foundRes = await foundPoster.post('/api/v1/lost-found').send({
      itemType: 'found',
      title: 'Copper Falcon Compass',
      category: 'Accessories',
      description: 'Small brass compass with a copper falcon engraving and code ZX417.',
      location: 'Library study hall',
      itemDate: '2026-12-10'
    });
    expect(foundRes.status).toBe(201);
    const foundItem = foundRes.body.data.item;

    const lostRes = await lostReporter.post('/api/v1/lost-found').send({
      itemType: 'lost',
      title: 'Copper compass',
      category: 'Accessories',
      description: 'My compass has a copper falcon engraving and the code ZX417.',
      location: 'Library',
      itemDate: '2026-12-10'
    });
    expect(lostRes.status).toBe(201);
    const lostItem = lostRes.body.data.item;

    const publicFoundList = await request(app).get('/api/v1/lost-found?itemType=found&search=Copper');
    const publicFound = publicFoundList.body.data.items.find((item) => item.id === foundItem.id);
    expect(publicFound).toEqual({
      id: foundItem.id,
      itemType: 'found',
      title: 'Copper Falcon Compass'
    });
    const ownerFoundList = await foundPoster.get('/api/v1/lost-found?itemType=found');
    expect(ownerFoundList.body.data.items.find((item) => item.id === foundItem.id).description)
      .toContain('copper falcon engraving');
    const adminFoundList = await admin.get('/api/v1/lost-found?itemType=found');
    expect(adminFoundList.body.data.items.find((item) => item.id === foundItem.id)).toEqual({
      id: foundItem.id,
      itemType: 'found',
      title: 'Copper Falcon Compass'
    });
    const otherLostList = await otherStudent.get('/api/v1/lost-found?itemType=lost');
    const otherLostItem = otherLostList.body.data.items.find((item) => item.id === lostItem.id);
    expect(otherLostItem).toEqual({
      id: lostItem.id,
      itemType: 'lost',
      title: 'Copper compass'
    });
    const ownerLostList = await lostReporter.get('/api/v1/lost-found?itemType=lost');
    expect(ownerLostList.body.data.items.find((item) => item.id === lostItem.id).description)
      .toContain('copper falcon engraving');

    const otherMatches = await otherStudent.get(`/api/v1/lost-found/${lostItem.id}/matches`);
    expect(otherMatches.status).toBe(403);

    const privateMatches = await lostReporter.get(`/api/v1/lost-found/${lostItem.id}/matches`);
    expect(privateMatches.status).toBe(200);
    const matchedItem = privateMatches.body.data.matches.find(({ item }) => item.id === foundItem.id);
    expect(matchedItem.item).toEqual({
      id: foundItem.id,
      itemType: 'found',
      title: 'Copper Falcon Compass'
    });

    const facultyMatches = await faculty.get(`/api/v1/lost-found/${lostItem.id}/matches`);
    const facultyMatch = facultyMatches.body.data.matches.find(({ item }) => item.id === foundItem.id);
    expect(facultyMatch.item.description).toContain('copper falcon engraving');
    expect(facultyMatch.matchingKeywords).toContain('copper');

    const newChat = await lostReporter.post(`/api/v1/lost-found/${foundItem.id}/contact`).send({
      message: 'I believe this compass is mine; can you check the engraving?'
    });
    expect(newChat.status).toBe(201);
    const chatId = newChat.body.data.contact.id;
    expect(newChat.body.data.contact.contact_info).toBeUndefined();

    const posterChats = await foundPoster.get('/api/v1/lost-found/conversations');
    expect(posterChats.status).toBe(200);
    expect(posterChats.body.data.conversations.find((chat) => chat.id === chatId).other_person).toBe('Priya Nair');

    const unauthorizedRead = await otherStudent.get(`/api/v1/lost-found/conversations/${chatId}/messages`);
    expect(unauthorizedRead.status).toBe(403);
    const unauthorizedReply = await otherStudent.post(`/api/v1/lost-found/conversations/${chatId}/messages`).send({
      message: 'This is not my conversation.'
    });
    expect(unauthorizedReply.status).toBe(403);
    expect((await faculty.get(`/api/v1/lost-found/${foundItem.id}/contacts`)).status).toBe(403);

    const posterReply = await foundPoster.post(`/api/v1/lost-found/conversations/${chatId}/messages`).send({
      message: 'Please describe the markings so I can verify.'
    });
    expect(posterReply.status).toBe(201);
    const chatMessages = await lostReporter.get(`/api/v1/lost-found/conversations/${chatId}/messages`);
    expect(chatMessages.status).toBe(200);
    expect(chatMessages.body.data.messages).toHaveLength(2);
    expect(chatMessages.body.data.messages[1].message).toContain('markings');

    const reopenedChat = await lostReporter.post(`/api/v1/lost-found/${foundItem.id}/contact`).send({
      message: 'Following up on the compass.'
    });
    expect(reopenedChat.status).toBe(201);
    expect(reopenedChat.body.data.contact.id).toBe(chatId);
    const updatedMessages = await foundPoster.get(`/api/v1/lost-found/conversations/${chatId}/messages`);
    expect(updatedMessages.body.data.messages).toHaveLength(3);

    const facultyReview = await faculty.get('/api/v1/lost-found/review');
    expect(facultyReview.status).toBe(200);
    expect(facultyReview.body.data.items.find((item) => item.id === foundItem.id).description)
      .toContain('copper falcon engraving');
    expect((await admin.get('/api/v1/lost-found/review')).status).toBe(403);

    const poster = queryOne('SELECT id FROM users WHERE email = ?', ['aarav.sharma@crestview.edu']);
    execute(
      `INSERT INTO lost_found_items (
        item_type, title, category, description, location, item_date, photo_path, poster_id
      ) VALUES ('found', 'Private photo test', 'Other', 'Private photo details', 'Library', '2026-12-10', '/uploads/private-found-test.jpg', ?)`,
      [poster.id]
    );
    expect((await request(app).get('/uploads/private-found-test.jpg')).status).toBe(403);
    expect((await otherStudent.get('/uploads/private-found-test.jpg')).status).toBe(403);
    expect((await foundPoster.get('/uploads/private-found-test.jpg')).status).toBe(404);
  });

  test('allows students to change their poll vote without counting a second vote', async () => {
    const studentAgent = request.agent(app);
    await studentAgent.post('/api/v1/auth/login').send({
      email: 'aarav.sharma@crestview.edu',
      password: 'Student@123'
    });

    const pollsRes = await studentAgent.get('/api/v1/polls');
    expect(pollsRes.status).toBe(200);
    const poll = pollsRes.body.data.items[0];
    const optionId = poll.options[0].id;
    const changedOptionId = poll.options[1].id;

    const firstVote = await studentAgent.post(`/api/v1/polls/${poll.id}/vote`).send({ optionId });
    expect(firstVote.status).toBe(200);
    expect(firstVote.body.message).toBe('Your vote has been recorded');
    const voteCountAfterFirstChoice = firstVote.body.data.poll.totalVotes;

    const changedVote = await studentAgent.post(`/api/v1/polls/${poll.id}/vote`).send({ optionId: changedOptionId });
    expect(changedVote.status).toBe(200);
    expect(changedVote.body.message).toBe('Your vote has been updated');
    expect(changedVote.body.data.poll.userVotedOptionId).toBe(changedOptionId);
    expect(changedVote.body.data.poll.totalVotes).toBe(voteCountAfterFirstChoice);

    const unchangedVote = await studentAgent.post(`/api/v1/polls/${poll.id}/vote`).send({ optionId: changedOptionId });
    expect(unchangedVote.status).toBe(200);
    expect(unchangedVote.body.message).toBe('Your selection is already recorded');
    expect(unchangedVote.body.data.poll.totalVotes).toBe(voteCountAfterFirstChoice);
  });
});
