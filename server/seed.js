const bcrypt = require('bcryptjs');
const { sequelize, models } = require('./models');

async function seed() {
  try {
    await sequelize.authenticate();
    await sequelize.sync({ alter: true });
    console.log('✅ Database connected for seeding');

    const count = await models.User.count();
    if (count > 0) {
      console.log('📊 Database already seeded. Exiting.');
      process.exit(0);
    }

    const users = [
      { name: 'Alice Student', email: 'alice@2.diu.edu.bd', password: 'password1', role: 'student' },
      { name: 'Bob Faculty', email: 'bob@2.diu.edu.bd', password: 'password2', role: 'faculty' },
      { name: 'Cara Alumni', email: 'cara@2.diu.edu.bd', password: 'password3', role: 'alumni' }
    ];

    for (const u of users) {
      const hash = await bcrypt.hash(u.password, 10);
      const user = await models.User.create({ 
        email: u.email, 
        name: u.name, 
        password_hash: hash, 
        role: u.role, 
        email_verified: true 
      });
      console.log('✅ Created user:', user.email, 'password:', u.password);
    }

    const alice = await models.User.findOne({ where: { email: 'alice@2.diu.edu.bd' } });
    const bob = await models.User.findOne({ where: { email: 'bob@2.diu.edu.bd' } });

    if (alice && bob) {
      await models.Post.create({ 
        userId: alice.id, 
        content: '🎉 Welcome to Diunexuss! This is a seeded post by Alice. Feel free to explore!' 
      });
      await models.Post.create({ 
        userId: bob.id, 
        content: '📢 Faculty announcement: Welcome all students to the new semester!' 
      });
      console.log('✅ Sample posts created');
    }

    if (alice) {
      const g = await models.Group.create({ 
        name: 'CS Students', 
        description: 'Group for Computer Science department students', 
        ownerId: alice.id 
      });
      await models.GroupMember.create({ 
        groupId: g.id, 
        userId: alice.id, 
        role: 'admin' 
      });
      console.log('✅ Sample group created');
    }

    console.log('🎉 Seeding complete!');
    console.log('\n📝 Demo Users:');
    console.log('  Alice Student: alice@2.diu.edu.bd / password1');
    console.log('  Bob Faculty: bob@2.diu.edu.bd / password2');
    console.log('  Cara Alumni: cara@2.diu.edu.bd / password3');
    
    process.exit(0);
  } catch (err) {
    console.error('❌ Seed error:', err);
    process.exit(1);
  }
}

seed();