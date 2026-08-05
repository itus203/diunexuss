const { Sequelize, DataTypes } = require('sequelize');

// ============ SQLite DATABASE ============
const sequelize = new Sequelize({
  dialect: 'sqlite',
  storage: './diunexuss.sqlite',
  logging: false
});

// ============ USER MODEL ============
const User = sequelize.define('User', {
  email: { type: DataTypes.STRING, unique: true, allowNull: false },
  name: { type: DataTypes.STRING, allowNull: false },
  password_hash: { type: DataTypes.STRING, allowNull: false },
  role: { type: DataTypes.ENUM('student', 'faculty', 'alumni'), defaultValue: 'student' },
  email_verified: { type: DataTypes.BOOLEAN, defaultValue: false },
  otp_code: { type: DataTypes.STRING, allowNull: true },
  otp_expires: { type: DataTypes.DATE, allowNull: true },
  profile_pic: { type: DataTypes.STRING, allowNull: true },
  cover_photo: { type: DataTypes.STRING, allowNull: true },
  bio: { type: DataTypes.TEXT, allowNull: true },
  location: { type: DataTypes.STRING, allowNull: true },
  website: { type: DataTypes.STRING, allowNull: true },
  is_online: { type: DataTypes.BOOLEAN, defaultValue: false },
  last_seen: { type: DataTypes.DATE, allowNull: true }
}, { timestamps: true });

// ============ POST MODEL ============
const Post = sequelize.define('Post', {
  content: { type: DataTypes.TEXT, allowNull: false },
  image: { type: DataTypes.STRING, allowNull: true },
  video: { type: DataTypes.STRING, allowNull: true },
  privacy: { type: DataTypes.ENUM('public', 'friends', 'only-me'), defaultValue: 'public' }
}, { timestamps: true });

// ============ STORY MODEL ============
const Story = sequelize.define('Story', {
  image: { type: DataTypes.STRING, allowNull: true },
  video: { type: DataTypes.STRING, allowNull: true },
  text: { type: DataTypes.TEXT, allowNull: true },
  expires_at: { type: DataTypes.DATE, allowNull: false }
}, { timestamps: true });

// ============ COMMENT MODEL ============
const Comment = sequelize.define('Comment', {
  content: { type: DataTypes.TEXT, allowNull: false },
  image: { type: DataTypes.STRING, allowNull: true }
}, { timestamps: true });

// ============ REACTION MODEL ============
const Reaction = sequelize.define('Reaction', {
  type: { 
    type: DataTypes.ENUM('like', 'love', 'haha', 'wow', 'sad', 'angry'), 
    defaultValue: 'like' 
  }
}, { timestamps: true });

// ============ GROUP MODEL ============
const Group = sequelize.define('Group', {
  name: { type: DataTypes.STRING, allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  cover_photo: { type: DataTypes.STRING, allowNull: true },
  privacy: { type: DataTypes.ENUM('public', 'private', 'secret'), defaultValue: 'public' }
}, { timestamps: true });

// ============ GROUP MEMBER ============
const GroupMember = sequelize.define('GroupMember', {
  role: { type: DataTypes.ENUM('member', 'admin', 'moderator'), defaultValue: 'member' }
}, { timestamps: true });

// ============ PAGE MODEL ============
const Page = sequelize.define('Page', {
  name: { type: DataTypes.STRING, allowNull: false },
  description: { type: DataTypes.TEXT, allowNull: true },
  category: { type: DataTypes.STRING, allowNull: true },
  cover_photo: { type: DataTypes.STRING, allowNull: true },
  profile_pic: { type: DataTypes.STRING, allowNull: true }
}, { timestamps: true });

// ============ PAGE LIKE ============
const PageLike = sequelize.define('PageLike', {}, { timestamps: true });

// ============ FRIENDSHIP ============
const Friendship = sequelize.define('Friendship', {
  status: { 
    type: DataTypes.ENUM('pending', 'accepted', 'blocked'), 
    defaultValue: 'pending' 
  }
}, { timestamps: true });

// ============ MESSAGE ============
const Message = sequelize.define('Message', {
  content: { type: DataTypes.TEXT, allowNull: false },
  image: { type: DataTypes.STRING, allowNull: true },
  is_read: { type: DataTypes.BOOLEAN, defaultValue: false },
  read_at: { type: DataTypes.DATE, allowNull: true }
}, { timestamps: true });

// ============ NOTIFICATION ============
const Notification = sequelize.define('Notification', {
  type: { 
    type: DataTypes.ENUM(
      'like', 'comment', 'share', 'friend_request', 
      'friend_accepted', 'group_invite', 'page_like', 
      'mention', 'message'
    ), 
    allowNull: false 
  },
  is_read: { type: DataTypes.BOOLEAN, defaultValue: false },
  data: { type: DataTypes.JSON, allowNull: true }
}, { timestamps: true });

// ============ SHARE ============
const Share = sequelize.define('Share', {
  content: { type: DataTypes.TEXT, allowNull: true }
}, { timestamps: true });

// ============ ASSOCIATIONS ============
User.hasMany(Post, { foreignKey: 'userId', as: 'posts' });
Post.belongsTo(User, { as: 'author', foreignKey: 'userId' });

User.hasMany(Story, { foreignKey: 'userId', as: 'stories' });
Story.belongsTo(User, { as: 'user', foreignKey: 'userId' });

Post.hasMany(Comment, { foreignKey: 'postId', as: 'comments' });
Comment.belongsTo(Post, { foreignKey: 'postId' });
Comment.belongsTo(User, { as: 'author', foreignKey: 'userId' });

Post.hasMany(Reaction, { foreignKey: 'postId', as: 'reactions' });
Reaction.belongsTo(Post, { foreignKey: 'postId' });
Reaction.belongsTo(User, { as: 'user', foreignKey: 'userId' });

Post.hasMany(Share, { foreignKey: 'postId', as: 'shares' });
Share.belongsTo(Post, { foreignKey: 'postId' });
Share.belongsTo(User, { as: 'user', foreignKey: 'userId' });

Group.belongsTo(User, { as: 'owner', foreignKey: 'ownerId' });
Group.belongsToMany(User, { through: GroupMember, foreignKey: 'groupId', otherKey: 'userId' });
User.belongsToMany(Group, { through: GroupMember, foreignKey: 'userId', otherKey: 'groupId' });

Page.belongsTo(User, { as: 'owner', foreignKey: 'ownerId' });
Page.belongsToMany(User, { through: PageLike, foreignKey: 'pageId', otherKey: 'userId' });
User.belongsToMany(Page, { through: PageLike, foreignKey: 'userId', otherKey: 'pageId' });

Friendship.belongsTo(User, { as: 'sender', foreignKey: 'senderId' });
Friendship.belongsTo(User, { as: 'receiver', foreignKey: 'receiverId' });

User.hasMany(Message, { as: 'sent_messages', foreignKey: 'senderId' });
User.hasMany(Message, { as: 'received_messages', foreignKey: 'receiverId' });
Message.belongsTo(User, { as: 'sender', foreignKey: 'senderId' });
Message.belongsTo(User, { as: 'receiver', foreignKey: 'receiverId' });

User.hasMany(Notification, { foreignKey: 'userId', as: 'notifications' });
Notification.belongsTo(User, { as: 'user', foreignKey: 'userId' });

async function initModels() {
  console.log('✅ SQLite Models ready');
}

module.exports = { 
  sequelize, 
  initModels, 
  models: { 
    User, Post, Story, Comment, Reaction, 
    Group, GroupMember, Page, PageLike, 
    Friendship, Message, Notification, Share 
  } 
};