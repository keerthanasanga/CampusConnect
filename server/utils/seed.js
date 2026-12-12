const bcrypt = require('bcryptjs');
const { initDatabase, execute, closeDb, isMysql } = require('../config/db');

function daysAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 19).replace('T', ' ');
}

async function seedDatabase({ closeAfter = true } = {}) {
  await initDatabase();

  // Clear existing data in dependency-safe order
  const tables = [
    'poll_votes',
    'poll_options',
    'polls',
    'lost_found_contacts',
    'lost_found_items',
    'event_rsvps',
    'events',
    'notices',
    'complaint_timeline',
    'complaints',
    'categories',
    'password_resets',
    'users',
    'departments'
  ];
  for (const t of tables) {
    await execute(`DELETE FROM ${t}`);
  }
  if (!isMysql()) await execute(`DELETE FROM sqlite_sequence`);

  // 1. Departments
  const deptData = [
    ['Academic Affairs', 'ACAD', 'Curriculum, timetables, exam schedules, and faculty coordination.', 'academics@crestview.edu'],
    ['Campus Infrastructure & Maintenance', 'INFRA', 'Classrooms, labs, Wi-Fi, water coolers, and electrical maintenance.', 'infra@crestview.edu'],
    ['Hostel & Residential Life', 'HOSTEL', 'Dormitory rooms, plumbing, housekeeping, and residential safety.', 'hostel@crestview.edu'],
    ['Dining & Canteen Services', 'CANTEEN', 'Mess hygiene, food quality, pricing, and cafeteria seating.', 'canteen@crestview.edu'],
    ['Campus Transport', 'TRANS', 'College shuttle buses, route timings, and parking facilities.', 'transport@crestview.edu'],
    ['Student Welfare & Discipline', 'SAFETY', 'Campus security, anti-ragging cell, lighting, and conduct.', 'welfare@crestview.edu']
  ];

  const deptIds = {};
  for (const [name, code, description, email] of deptData) {
    const res = await execute(
      'INSERT INTO departments (name, code, description, contact_email) VALUES (?, ?, ?, ?)',
      [name, code, description, email]
    );
    deptIds[code] = res.lastInsertRowid;
  }

  // 2. Categories (VoiceBox Topics)
  const categoryData = [
    ['Academics', 'academics', 'Lectures, lab equipment, exam timetables, and grading concerns.', deptIds.ACAD, 'bi-mortarboard'],
    ['Infrastructure', 'infrastructure', 'Classrooms, Wi-Fi connectivity, projectors, and restrooms.', deptIds.INFRA, 'bi-building-gear'],
    ['Hostel', 'hostel', 'Hostel rooms, water supply, laundry, and curfew rules.', deptIds.HOSTEL, 'bi-houses'],
    ['Canteen', 'canteen', 'Cafeteria hygiene, mess menu quality, and billing issues.', deptIds.CANTEEN, 'bi-cup-hot'],
    ['Transport', 'transport', 'Shuttle frequency, bus pass issues, and parking.', deptIds.TRANS, 'bi-bus-front'],
    ['Safety and conduct', 'safety-and-conduct', 'Harassment, campus lighting, security, and code of conduct.', deptIds.SAFETY, 'bi-shield-check'],
    ['Other', 'other', 'General campus suggestions and miscellaneous requests.', deptIds.ACAD, 'bi-chat-dots']
  ];

  for (const [name, slug, description, defaultDeptId, icon] of categoryData) {
    await execute(
      `INSERT INTO categories (name, slug, description, default_department_id, icon, is_active)
       VALUES (?, ?, ?, ?, ?, 1)`,
      [name, slug, description, defaultDeptId, icon]
    );
  }

  // 3. Users
  const adminHash = await bcrypt.hash('Admin@123', 10);
  const facultyHash = await bcrypt.hash('Faculty@123', 10);
  const studentHash = await bcrypt.hash('Student@123', 10);

  const adminId = (await execute(
    `INSERT INTO users (full_name, email, roll_number, password_hash, role, department_id, avatar_color, bio)
     VALUES (?, ?, NULL, ?, 'admin', NULL, '#16194A', 'Chief Campus Portal Administrator')`,
    ['Dr. Kavita Deshmukh', 'admin@crestview.edu', adminHash]
  )).lastInsertRowid;

  const facultyAcadId = (await execute(
    `INSERT INTO users (full_name, email, roll_number, password_hash, role, department_id, avatar_color, bio)
     VALUES (?, ?, NULL, ?, 'faculty', ?, '#12B5A2', 'Dean of Academic Affairs')`,
    ['Prof. Arvind Mehta', 'dr.mehta@crestview.edu', facultyHash, deptIds.ACAD]
  )).lastInsertRowid;

  const facultyInfraId = (await execute(
    `INSERT INTO users (full_name, email, roll_number, password_hash, role, department_id, avatar_color, bio)
     VALUES (?, ?, NULL, ?, 'faculty', ?, '#FFB703', 'Head of Campus Infrastructure')`,
    ['Eng. Rajesh Kulkarni', 'rajesh.infra@crestview.edu', facultyHash, deptIds.INFRA]
  )).lastInsertRowid;

  const facultyHostelId = (await execute(
    `INSERT INTO users (full_name, email, roll_number, password_hash, role, department_id, avatar_color, bio)
     VALUES (?, ?, NULL, ?, 'faculty', ?, '#EF476F', 'Chief Hostel Warden')`,
    ['Dr. Anita Nair', 'anita.hostel@crestview.edu', facultyHash, deptIds.HOSTEL]
  )).lastInsertRowid;

  const studentRows = [
    ['Aarav Sharma', 'aarav.sharma@crestview.edu', 'CIT2024CS014', deptIds.ACAD, '#16194A'],
    ['Priya Nair', 'priya.nair@crestview.edu', 'CIT2024EC028', deptIds.ACAD, '#12B5A2'],
    ['Rohan Verma', 'rohan.verma@crestview.edu', 'CIT2023ME042', deptIds.INFRA, '#EF476F'],
    ['Sneha Kapoor', 'sneha.kapoor@crestview.edu', 'CIT2025IT009', deptIds.ACAD, '#FFB703'],
    ['Vikram Rao', 'vikram.rao@crestview.edu', 'CIT2024CE019', deptIds.INFRA, '#3D449B']
  ];

  const studentIds = [];
  for (const [name, email, roll, deptId, color] of studentRows) {
    const id = (await execute(
      `INSERT INTO users (full_name, email, roll_number, password_hash, role, department_id, avatar_color)
       VALUES (?, ?, ?, ?, 'student', ?, ?)`,
      [name, email, roll, studentHash, deptId, color]
    )).lastInsertRowid;
    studentIds.push(id);
  }

  // 4. 20 Realistic Complaints
  const complaintsSeed = [
    {
      trackingId: 'VB-4821',
      topic: 'Infrastructure',
      urgency: 'High',
      description: 'Wi-Fi access points on the 3rd floor of Turing Block drop packets every 15 minutes during afternoon lab sessions.',
      isAnonymous: 0,
      authorId: studentIds[0],
      deptId: deptIds.INFRA,
      facultyId: facultyInfraId,
      status: 'In progress',
      expectedDate: '2026-12-18',
      daysAgo: 2,
      escalated: 0,
      comment: 'Network engineering team replaced one faulty switch; testing remaining two APs.'
    },
    {
      trackingId: 'VB-4822',
      topic: 'Hostel',
      urgency: 'High',
      description: 'Hot water solar heater in Hostel B (North Wing) has been offline since Monday morning.',
      isAnonymous: 0,
      authorId: studentIds[1],
      deptId: deptIds.HOSTEL,
      facultyId: facultyHostelId,
      status: 'Assigned',
      expectedDate: '2026-12-15',
      daysAgo: 3,
      escalated: 0,
      comment: 'Plumbing and solar maintenance crew scheduled for inspection tomorrow 9 AM.'
    },
    {
      trackingId: 'VB-4823',
      topic: 'Safety and conduct',
      urgency: 'High',
      description: 'Streetlights along the pathway between the Central Library and Girls Hostel are flickering and two poles are completely dark after 7 PM.',
      isAnonymous: 1,
      authorId: null,
      deptId: deptIds.SAFETY,
      facultyId: null,
      status: 'In progress',
      expectedDate: '2026-12-14',
      daysAgo: 4,
      escalated: 0,
      comment: 'Temporary floodlight installed; LED replacements ordered.'
    },
    {
      trackingId: 'VB-4824',
      topic: 'Canteen',
      urgency: 'Medium',
      description: 'Separate vegetarian serving counter in the main cafeteria frequently runs out of trays during the 1 PM rush hour.',
      isAnonymous: 1,
      authorId: null,
      deptId: deptIds.CANTEEN,
      facultyId: null,
      status: 'Resolved',
      expectedDate: '2026-12-10',
      daysAgo: 6,
      escalated: 0,
      comment: 'Added 120 extra stainless steel trays and assigned an additional staff member between 12:45 PM and 2:00 PM.'
    },
    {
      trackingId: 'VB-4825',
      topic: 'Academics',
      urgency: 'Medium',
      description: 'CS304 Data Structures lab manuals on the portal still reference last semester compiler flags.',
      isAnonymous: 0,
      authorId: studentIds[0],
      deptId: deptIds.ACAD,
      facultyId: facultyAcadId,
      status: 'Resolved',
      expectedDate: '2026-12-09',
      daysAgo: 5,
      escalated: 0,
      comment: 'Updated Lab Manual v2.4 uploaded to the Academic Portal.'
    },
    {
      trackingId: 'VB-4826',
      topic: 'Transport',
      urgency: 'Medium',
      description: 'Route 4 morning shuttle (Westgate) arrives 20 minutes late twice a week, causing students to miss 8:30 AM tutorials.',
      isAnonymous: 0,
      authorId: studentIds[2],
      deptId: deptIds.TRANS,
      facultyId: null,
      status: 'Received',
      expectedDate: null,
      daysAgo: 9,
      escalated: 1,
      comment: 'Escalated after 7 days; transport coordinator reviewing morning departure slot.'
    },
    {
      trackingId: 'VB-4827',
      topic: 'Infrastructure',
      urgency: 'Low',
      description: 'Projector bulb in Lecture Hall LH-202 appears very dim; text on slides is difficult to read from the back rows.',
      isAnonymous: 0,
      authorId: studentIds[3],
      deptId: deptIds.INFRA,
      facultyId: facultyInfraId,
      status: 'Closed',
      expectedDate: '2026-12-04',
      daysAgo: 12,
      escalated: 0,
      comment: 'New Epson laser projector module installed and calibrated. Confirmed by student.'
    },
    {
      trackingId: 'VB-4828',
      topic: 'Hostel',
      urgency: 'Medium',
      description: 'Common washing machine #2 in Emerald Hostel ground floor displays an E4 drain error mid-cycle.',
      isAnonymous: 0,
      authorId: studentIds[4],
      deptId: deptIds.HOSTEL,
      facultyId: facultyHostelId,
      status: 'In progress',
      expectedDate: '2026-12-16',
      daysAgo: 3,
      escalated: 0,
      comment: 'Technician ordered replacement drain pump valve.'
    },
    {
      trackingId: 'VB-4829',
      topic: 'Academics',
      urgency: 'High',
      description: 'Clash between Open Elective OE-210 and Mechanical Core ME-302 mid-term exam timings on Dec 22.',
      isAnonymous: 0,
      authorId: studentIds[2],
      deptId: deptIds.ACAD,
      facultyId: facultyAcadId,
      status: 'Assigned',
      expectedDate: '2026-12-14',
      daysAgo: 1,
      escalated: 0,
      comment: 'Exam cell is verifying affected student roll list to reschedule OE-210.'
    },
    {
      trackingId: 'VB-4830',
      topic: 'Other',
      urgency: 'Low',
      description: 'Requesting bicycle air pump station near the Sports Complex rack.',
      isAnonymous: 1,
      authorId: null,
      deptId: deptIds.INFRA,
      facultyId: facultyInfraId,
      status: 'Closed',
      expectedDate: '2026-12-01',
      daysAgo: 15,
      escalated: 0,
      comment: 'Dual-valve floor pump and repair stand installed near the Basketball Court entrance.'
    },
    {
      trackingId: 'VB-4831',
      topic: 'Canteen',
      urgency: 'High',
      description: 'Water dispenser next to the North Canteen billing counter needs immediate filter cartridge replacement.',
      isAnonymous: 0,
      authorId: studentIds[1],
      deptId: deptIds.CANTEEN,
      facultyId: null,
      status: 'Resolved',
      expectedDate: '2026-12-11',
      daysAgo: 2,
      escalated: 0,
      comment: 'RO membrane and sediment filter replaced and TDS tested at 48 ppm.'
    },
    {
      trackingId: 'VB-4832',
      topic: 'Infrastructure',
      urgency: 'Medium',
      description: 'Air conditioning unit in Digital Electronics Lab B-104 leaks condensation onto workbench #6.',
      isAnonymous: 0,
      authorId: studentIds[0],
      deptId: deptIds.INFRA,
      facultyId: facultyInfraId,
      status: 'Received',
      expectedDate: null,
      daysAgo: 8,
      escalated: 1,
      comment: 'Auto-escalated after 7 days; HVAC contractor dispatched.'
    },
    {
      trackingId: 'VB-4833',
      topic: 'Safety and conduct',
      urgency: 'Medium',
      description: 'Visitors without temporary gate passes were noticed parking near the academic quad during fest prep.',
      isAnonymous: 1,
      authorId: null,
      deptId: deptIds.SAFETY,
      facultyId: null,
      status: 'Resolved',
      expectedDate: '2026-12-08',
      daysAgo: 6,
      escalated: 0,
      comment: 'Security desk instructed to enforce visitor QR badge checks at Gate 2.'
    },
    {
      trackingId: 'VB-4834',
      topic: 'Hostel',
      urgency: 'Low',
      description: 'Reading room in Hostel A closes at 11 PM; students request extending hours to 1 AM during finals.',
      isAnonymous: 0,
      authorId: studentIds[3],
      deptId: deptIds.HOSTEL,
      facultyId: facultyHostelId,
      status: 'Closed',
      expectedDate: '2026-12-05',
      daysAgo: 10,
      escalated: 0,
      comment: 'Reading room hours extended to 1:30 AM through end of semester exams.'
    },
    {
      trackingId: 'VB-4835',
      topic: 'Academics',
      urgency: 'Medium',
      description: 'Oscilloscope probes at bench 3 and bench 7 in ECE Lab need recalibration before practical assessments.',
      isAnonymous: 0,
      authorId: studentIds[1],
      deptId: deptIds.ACAD,
      facultyId: facultyAcadId,
      status: 'In progress',
      expectedDate: '2026-12-15',
      daysAgo: 2,
      escalated: 0,
      comment: 'Lab technician testing replacement BNC probes.'
    },
    {
      trackingId: 'VB-4836',
      topic: 'Transport',
      urgency: 'Low',
      description: 'Add a 6:30 PM evening return shuttle for students staying back for library & club activities.',
      isAnonymous: 0,
      authorId: studentIds[4],
      deptId: deptIds.TRANS,
      facultyId: null,
      status: 'Assigned',
      expectedDate: '2026-12-20',
      daysAgo: 4,
      escalated: 0,
      comment: 'Transport office surveying evening ridership demand.'
    },
    {
      trackingId: 'VB-4837',
      topic: 'Canteen',
      urgency: 'Low',
      description: 'Please display clear allergen labels (peanuts, dairy, gluten) beside daily specials at the Night Canteen.',
      isAnonymous: 1,
      authorId: null,
      deptId: deptIds.CANTEEN,
      facultyId: null,
      status: 'Received',
      expectedDate: null,
      daysAgo: 1,
      escalated: 0,
      comment: 'Complaint received and logged into VoiceBox.'
    },
    {
      trackingId: 'VB-4838',
      topic: 'Other',
      urgency: 'Medium',
      description: 'Campus ATM near Administrative Block has been out of cash since Friday afternoon.',
      isAnonymous: 0,
      authorId: studentIds[0],
      deptId: deptIds.INFRA,
      facultyId: facultyInfraId,
      status: 'Closed',
      expectedDate: '2026-12-06',
      daysAgo: 9,
      escalated: 0,
      comment: 'Bank cash-replenishment team serviced the ATM; operational.'
    },
    {
      trackingId: 'VB-4839',
      topic: 'Infrastructure',
      urgency: 'High',
      description: 'Main Library basement quiet-study HVAC vent makes a loud rattling sound.',
      isAnonymous: 0,
      authorId: studentIds[3],
      deptId: deptIds.INFRA,
      facultyId: facultyInfraId,
      status: 'Assigned',
      expectedDate: '2026-12-16',
      daysAgo: 2,
      escalated: 0,
      comment: 'Maintenance team scheduled acoustic damper check.'
    },
    {
      trackingId: 'VB-4840',
      topic: 'Hostel',
      urgency: 'High',
      description: 'Broken latch on 2nd-floor balcony door in Cedar Hostel wing creates wind noise and security concern.',
      isAnonymous: 1,
      authorId: null,
      deptId: deptIds.HOSTEL,
      facultyId: facultyHostelId,
      status: 'Received',
      expectedDate: null,
      daysAgo: 0,
      escalated: 0,
      comment: 'Complaint received and logged into VoiceBox.'
    }
  ];

  for (const c of complaintsSeed) {
    const res = await execute(
      `INSERT INTO complaints (
        tracking_id, topic, urgency, description, is_anonymous, author_id,
        assigned_department_id, assigned_faculty_id, status, expected_resolution_date,
        resolution_note, escalated_to_admin, escalated_at, resolved_at, closed_at,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
          ?, ?, ?, ?, ?
      )`,
      [
        c.trackingId,
        c.topic,
        c.urgency,
        c.description,
        c.isAnonymous,
        c.isAnonymous ? null : c.authorId,
        c.deptId,
        c.facultyId,
        c.status,
        c.expectedDate,
        c.status === 'Resolved' || c.status === 'Closed' ? c.comment : '',
        c.escalated,
        c.escalated ? daysAgo(1) : null,
        ['Resolved', 'Closed'].includes(c.status) ? daysAgo(1) : null,
        c.status === 'Closed' ? daysAgo(0) : null,
        daysAgo(c.daysAgo),
        daysAgo(Math.max(0, c.daysAgo - 1))
      ]
    );

    const cid = res.lastInsertRowid;
    await execute(
      `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public, created_at)
       VALUES (?, 'Received', 'Complaint received and logged into VoiceBox.', ?, ?, ?, 1, ?)`,
      [
        cid,
        c.isAnonymous ? null : c.authorId,
        c.isAnonymous ? 'anonymous' : 'student',
        c.isAnonymous ? 'Anonymous Student' : 'Student',
        daysAgo(c.daysAgo)
      ]
    );

    if (c.status !== 'Received') {
      await execute(
        `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public, created_at)
         VALUES (?, ?, ?, ?, 'faculty', 'Department Coordinator', 1, ?)`,
        [cid, c.status, c.comment, c.facultyId || adminId, daysAgo(Math.max(0, c.daysAgo - 1))]
      );
    }

    if (c.escalated) {
      await execute(
        `INSERT INTO complaint_timeline (complaint_id, status, comment, actor_id, actor_role, actor_name, is_public, created_at)
         VALUES (?, ?, 'Automatically escalated to Admin after 7 days without resolution.', NULL, 'system', 'VoiceBox Escalation Monitor', 1, ?)`,
        [cid, c.status, daysAgo(1)]
      );
    }
  }

  // 5. Notices
  const noticesSeed = [
    [
      'Winter End-Semester Examination Timetable Published',
      'Academics',
      'The final timetable for Odd Semester theory and practical examinations is now live. Students with elective clashes must report via VoiceBox before December 16.',
      1,
      facultyAcadId,
      deptIds.ACAD
    ],
    [
      '24x7 Central Library Extended Hours During Finals Week',
      'Campus Life',
      'Starting December 15 through December 30, the Central Library reading hall and silent pods will remain open until 2:00 AM. Carry your college ID card for late-evening entry.',
      1,
      adminId,
      null
    ],
    [
      'Campus Shuttle Route 4 & Evening Express Update',
      'Transport',
      'An additional express shuttle departing Main Gate at 6:30 PM for Westgate and Metro Station will run on trial from Monday.',
      1,
      adminId,
      deptIds.TRANS
    ],
    [
      'Hostel Winter Maintenance & Solar Heater Upgrade',
      'Hostel',
      'Maintenance teams will inspect rooftop solar manifolds in Hostel A, B, and Cedar blocks this Saturday between 10 AM and 2 PM.',
      0,
      facultyHostelId,
      deptIds.HOSTEL
    ],
    [
      'Annual Innovation & Hackathon Project Submissions Open',
      'Events',
      'Teams of 2-4 students can register for BuildFest 2026 under AI, Sustainability, and Civic Tech tracks. Top 3 teams receive seed grants.',
      0,
      adminId,
      deptIds.ACAD
    ],
    [
      'Campus Wi-Fi Maintenance Window (Sunday 2 AM - 4 AM)',
      'Infrastructure',
      'Core fiber switches in Turing and Faraday blocks will undergo firmware patching. Expect brief 10-minute interruptions.',
      0,
      facultyInfraId,
      deptIds.INFRA
    ]
  ];

  for (const [title, category, content, isPinned, authorId, deptId] of noticesSeed) {
    await execute(
      `INSERT INTO notices (title, category, content, is_pinned, author_id, department_id)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [title, category, content, isPinned, authorId, deptId]
    );
  }

  // 6. Events
  const eventsSeed = [
    [
      'BuildFest 2026: 24-Hour Campus Hackathon',
      'Collaborate across departments to prototype practical solutions for smart campuses, clean energy, and accessible learning. Mentors from alumni engineering teams will guide every squad.',
      '2026-12-20T09:00',
      'Innovation Atrium, Turing Block',
      'Tech & Innovation',
      180
    ],
    [
      'Winter Acoustics & Open Mic Night',
      'Unwind before finals with live student bands, poetry, and hot cocoa at the Amphitheatre.',
      '2026-12-18T18:30',
      'Open Air Amphitheatre',
      'Cultural',
      250
    ],
    [
      'Resume & System Design Clinic with Alumni',
      'Hands-on mock interviews and portfolio reviews hosted by Crestview alumni working at leading product teams.',
      '2026-12-22T14:00',
      'Auditorium Hall B',
      'Career',
      120
    ],
    [
      'Inter-Hostel Badminton & Table Tennis Finals',
      'Cheer for your hostel teams in the championship finals followed by medal ceremony.',
      '2026-12-24T16:00',
      'Indoor Sports Arena',
      'Sports',
      300
    ]
  ];

  const eventIds = [];
  for (const [title, description, eventDate, venue, category, maxCapacity] of eventsSeed) {
    const eid = (await execute(
      `INSERT INTO events (title, description, event_date, venue, category, max_capacity, organizer_id)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [title, description, `${eventDate.replace('T', ' ')}:00`, venue, category, maxCapacity, adminId]
    )).lastInsertRowid;
    eventIds.push(eid);
  }

  await execute(`INSERT INTO event_rsvps (event_id, user_id, status, note) VALUES (?, ?, 'attending', 'Full-stack team')`, [eventIds[0], studentIds[0]]);
  await execute(`INSERT INTO event_rsvps (event_id, user_id, status, note) VALUES (?, ?, 'attending', 'Hardware track')`, [eventIds[0], studentIds[1]]);
  await execute(`INSERT INTO event_rsvps (event_id, user_id, status, note) VALUES (?, ?, 'attending', '')`, [eventIds[1], studentIds[0]]);
  await execute(`INSERT INTO event_rsvps (event_id, user_id, status, note) VALUES (?, ?, 'attending', '')`, [eventIds[2], studentIds[3]]);

  // 7. Lost & Found
  const lfSeed = [
    ['lost', 'Space Gray USB-C Multiport Hub & Flash Drive', 'Electronics', 'Left near workbench #4 in Turing Lab 302 after afternoon compiler lab. Has a small yellow sticker on the cable.', 'Turing Block Lab 302', '2026-12-10', 'open', studentIds[0]],
    ['found', 'Matte Navy Insulated Water Bottle (750ml)', 'Accessories', 'Found on the second-row bench in Lecture Hall LH-105 after the 11 AM lecture.', 'Lecture Hall LH-105', '2026-12-10', 'open', studentIds[1]],
    ['found', 'Student ID Card — Mechanical Dept (Rohan V.)', 'ID & Cards', 'Picked up near the Central Cafeteria ATM kiosk. Handed safely to hostel reception / contact me.', 'Central Cafeteria ATM', '2026-12-09', 'open', studentIds[3]],
    ['lost', 'Black Casio Scientific Calculator (fx-991EX)', 'Books & Stationery', 'Lost in Exam Hall 2 during mock quiz. Name initials "V.R." scratched on back cover.', 'Faraday Block Hall 2', '2026-12-08', 'returned', studentIds[4]],
    ['found', 'Wireless Earbuds Charging Case (White)', 'Electronics', 'Found on the shuttle bus Route 2 seat #11 at 9:15 AM.', 'Campus Shuttle Route 2', '2026-12-11', 'open', studentIds[2]]
  ];

  const lfIds = [];
  for (const [type, title, cat, desc, loc, dt, status, posterId] of lfSeed) {
    const id = (await execute(
      `INSERT INTO lost_found_items (item_type, title, category, description, location, item_date, status, poster_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [type, title, cat, desc, loc, dt, status, posterId]
    )).lastInsertRowid;
    lfIds.push(id);
  }

  await execute(
    `INSERT INTO lost_found_contacts (item_id, sender_id, message, contact_info)
     VALUES (?, ?, 'Hi! I think that might be my USB-C hub — I was at workbench 4 at 3 PM.', 'aarav.sharma@crestview.edu')`,
    [lfIds[0], studentIds[2]]
  );

  // 8. Polls
  const poll1Id = (await execute(
    `INSERT INTO polls (question, description, category, closes_at, is_active, created_by)
     VALUES (?, ?, ?, '2026-12-28', 1, ?)`,
    [
      'Which new evening shuttle route would help you most?',
      'Help the Campus Transport Office prioritize next semester shuttle expansion.',
      'Transport',
      adminId
    ]
  )).lastInsertRowid;

  const p1Opts = [];
  for (const [idx, text] of [
    '6:30 PM Express to Metro Station',
    '7:30 PM Loop via Westgate & Tech Park',
    'Weekend Library Shuttle (Sat/Sun)',
    'Current schedule works well'
  ].entries()) {
    p1Opts.push((await execute('INSERT INTO poll_options (poll_id, option_text, sort_order) VALUES (?, ?, ?)', [poll1Id, text, idx])).lastInsertRowid);
  }

  await execute('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [poll1Id, p1Opts[0], studentIds[1]]);
  await execute('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [poll1Id, p1Opts[0], studentIds[2]]);
  await execute('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [poll1Id, p1Opts[1], studentIds[3]]);
  await execute('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [poll1Id, p1Opts[2], studentIds[4]]);

  const poll2Id = (await execute(
    `INSERT INTO polls (question, description, category, closes_at, is_active, created_by)
     VALUES (?, ?, ?, '2026-12-25', 1, ?)`,
    [
      'What healthy option should we add to the Night Canteen menu?',
      'Vote for the top item to be piloted next week at the Central Cafeteria.',
      'Dining',
      adminId
    ]
  )).lastInsertRowid;

  const p2Opts = [];
  for (const [idx, text] of [
    'Grilled Paneer & Millet Bowls',
    'Fresh Fruit & Protein Smoothies',
    'South Indian Idli/Dosa Counter',
    'Whole-Wheat Wraps & Salads'
  ].entries()) {
    p2Opts.push((await execute('INSERT INTO poll_options (poll_id, option_text, sort_order) VALUES (?, ?, ?)', [poll2Id, text, idx])).lastInsertRowid);
  }

  await execute('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [poll2Id, p2Opts[0], studentIds[1]]);
  await execute('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [poll2Id, p2Opts[2], studentIds[2]]);
  await execute('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [poll2Id, p2Opts[2], studentIds[3]]);

  const poll3Id = (await execute(
    `INSERT INTO polls (question, description, category, closes_at, is_active, created_by)
     VALUES (?, ?, ?, '2026-12-30', 1, ?)`,
    [
      'Preferred format for January Career Prep Workshops?',
      'Select the workshop format that fits best alongside regular lab hours.',
      'Academics',
      adminId
    ]
  )).lastInsertRowid;

  const p3Opts = [];
  for (const [idx, text] of [
    'Hands-on Saturday morning bootcamps',
    'Short 45-min evening alumni AMAs',
    '1-on-1 resume review clinics'
  ].entries()) {
    p3Opts.push((await execute('INSERT INTO poll_options (poll_id, option_text, sort_order) VALUES (?, ?, ?)', [poll3Id, text, idx])).lastInsertRowid);
  }
  await execute('INSERT INTO poll_votes (poll_id, option_id, user_id) VALUES (?, ?, ?)', [poll3Id, p3Opts[0], studentIds[4]]);

  console.log('Seed completed: 6 departments, 7 categories, 9 users, 20 complaints, 6 notices, 4 events, 5 lost & found items, 3 polls.');
  if (closeAfter) {
    await closeDb();
  }
}

if (require.main === module) {
  seedDatabase()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}

module.exports = { seedDatabase };
