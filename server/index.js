const express = require('express');
const http = require('http');
const path = require('path');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const multer = require('multer');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const fs = require('fs');
const { initModels, sequelize, models } = require('./models');
const { sendMail } = require('./mailer');
require('dotenv').config();

const app = express();
const server = http.createServer(app);
const io = require('socket.io')(server, {
  cors: { origin: "*", methods: ["GET", "POST"] }
});

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'devsecret';
const ALLOWED_DOMAIN = process.env.ALLOWED_DOMAIN || '2.diu.edu.bd';

// ============ MIDDLEWARE ============
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const limiter = rateLimit({ 
  windowMs: 1000 * 60, 
  max: 200,
  message: { error: 'Too many requests, please try again later.' }
});
app.use(limiter);

// ============ STATIC FILES ============
app.use(express.static(path.join(__dirname, 'public')));
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// ============ UPLOADS FOLDER ============
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// ============ FILE UPLOAD ============
const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const unique = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, unique + path.extname(file.originalname));
  }
});

const upload = multer({ 
  storage: storage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4'];
    cb(null, allowed.includes(file.mimetype));
  }
});

// ============ HELPERS ============
function generateOTP() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function authMiddleware(req, res, next) {
  const auth = req.headers.authorization;
  if (!auth) return res.status(401).json({ error: 'No token provided' });
  const token = auth.split(' ')[1];
  try {
    const data = jwt.verify(token, JWT_SECRET);
    req.user = data;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

// ============ AUTH ROUTES ============
app.post('/api/register', async (req, res) => {
  try {
    const { email, name, password, role } = req.body;
    if (!email || !password || !name) {
      return res.status(400).json({ error: 'All fields are required' });
    }
    if (!email.endsWith(ALLOWED_DOMAIN)) {
      return res.status(400).json({ error: `Use your university email (@${ALLOWED_DOMAIN})` });
    }
    const existing = await models.User.findOne({ where: { email } });
    if (existing) {
      return res.status(400).json({ error: 'Email already registered' });
    }
    const hash = await bcrypt.hash(password, 10);
    const otp = generateOTP();
    const expires = new Date(Date.now() + 15 * 60 * 1000);
    const user = await models.User.create({ 
      email, name, password_hash: hash, role, 
      email_verified: false, otp_code: otp, otp_expires: expires 
    });

    const { preview } = await sendMail({
      to: email,
      subject: '🔐 Diunexuss Email Verification',
      text: `Your OTP: ${otp}`,
      html: `<h2>Welcome to Diunexuss!</h2><p>Your verification code is: <b style="font-size:24px;">${otp}</b></p><p>This code will expire in 15 minutes.</p>`
    });

    console.log('📧 OTP sent. Preview:', preview);
    res.json({ id: user.id, email: user.email, preview, message: 'OTP sent! Check your email.' });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/verify-otp', async (req, res) => {
  try {
    const { email, otp } = req.body;
    const user = await models.User.findOne({ where: { email } });
    if (!user) return res.status(400).json({ error: 'User not found' });
    if (user.email_verified) return res.json({ message: 'Already verified' });
    if (!user.otp_code || !user.otp_expires) {
      return res.status(400).json({ error: 'No OTP pending. Request a new one.' });
    }
    if (new Date() > new Date(user.otp_expires)) {
      return res.status(400).json({ error: 'OTP expired. Request a new one.' });
    }
    if (otp !== user.otp_code) {
      return res.status(400).json({ error: 'Invalid OTP' });
    }
    user.email_verified = true;
    user.otp_code = null;
    user.otp_expires = null;
    await user.save();
    res.json({ message: '✅ Email verified successfully!' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/resend-otp', async (req, res) => {
  try {
    const { email } = req.body;
    const user = await models.User.findOne({ where: { email } });
    if (!user) return res.status(400).json({ error: 'User not found' });
    if (user.email_verified) return res.status(400).json({ error: 'Already verified' });
    const otp = generateOTP();
    const expires = new Date(Date.now() + 15 * 60 * 1000);
    user.otp_code = otp;
    user.otp_expires = expires;
    await user.save();
    const { preview } = await sendMail({
      to: email,
      subject: '🔄 New OTP for Diunexuss',
      text: `Your new OTP: ${otp}`,
      html: `<h3>Your new OTP: <b style="font-size:24px;">${otp}</b></h3>`
    });
    res.json({ message: 'OTP resent!', preview });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await models.User.findOne({ where: { email } });
    if (!user) return res.status(400).json({ error: 'Invalid credentials' });
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(400).json({ error: 'Invalid credentials' });
    if (!user.email_verified) {
      return res.status(403).json({ error: 'Email not verified. Check your email.' });
    }
    user.is_online = true;
    user.last_seen = new Date();
    await user.save();
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ token, user: { id: user.id, email: user.email, name: user.name, role: user.role, profile_pic: user.profile_pic } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ UPLOAD ============
app.post('/api/upload', authMiddleware, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  res.json({ url: `/uploads/${req.file.filename}`, filename: req.file.filename });
});

// ============ POSTS ============
app.get('/api/posts', authMiddleware, async (req, res) => {
  try {
    const posts = await models.Post.findAll({
      include: [
        { model: models.User, as: 'author', attributes: ['id', 'name', 'email', 'profile_pic'] },
        { model: models.Comment, as: 'comments', include: [{ model: models.User, as: 'author', attributes: ['id', 'name', 'profile_pic'] }], limit: 3, order: [['createdAt', 'DESC']] },
        { model: models.Reaction, as: 'reactions', include: [{ model: models.User, as: 'user', attributes: ['id', 'name'] }] }
      ],
      order: [['createdAt', 'DESC']]
    });
    res.json(posts);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/posts', authMiddleware, upload.single('image'), async (req, res) => {
  try {
    const { content, privacy } = req.body;
    const image = req.file ? `/uploads/${req.file.filename}` : null;
    const post = await models.Post.create({ userId: req.user.id, content, image, privacy: privacy || 'public' });
    const full = await models.Post.findOne({
      where: { id: post.id },
      include: [{ model: models.User, as: 'author', attributes: ['id', 'name', 'email', 'profile_pic'] }]
    });
    io.emit('post-created', full);
    res.json(full);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.delete('/api/posts/:postId', authMiddleware, async (req, res) => {
  try {
    const post = await models.Post.findByPk(req.params.postId);
    if (!post) return res.status(404).json({ error: 'Post not found' });
    if (post.userId !== req.user.id) return res.status(403).json({ error: 'Unauthorized' });
    await post.destroy();
    io.emit('post-deleted', { postId: req.params.postId });
    res.json({ message: 'Post deleted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ COMMENTS ============
app.post('/api/posts/:postId/comments', authMiddleware, async (req, res) => {
  try {
    const { postId } = req.params;
    const { content } = req.body;
    const comment = await models.Comment.create({ content, postId: parseInt(postId), userId: req.user.id });
    const full = await models.Comment.findOne({
      where: { id: comment.id },
      include: [{ model: models.User, as: 'author', attributes: ['id', 'name', 'profile_pic'] }]
    });
    io.emit('comment-created', { postId, comment: full });
    const post = await models.Post.findByPk(postId);
    if (post && post.userId !== req.user.id) {
      io.to('user-' + post.userId).emit('notification', { type: 'comment', postId, comment: full, from: req.user.name });
    }
    res.json(full);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ REACTIONS ============
app.post('/api/posts/:postId/reactions', authMiddleware, async (req, res) => {
  try {
    const { postId } = req.params;
    const { type } = req.body;
    let reaction = await models.Reaction.findOne({ where: { postId: parseInt(postId), userId: req.user.id } });
    if (reaction) {
      if (reaction.type === type) {
        await reaction.destroy();
        io.emit('reaction-removed', { postId, userId: req.user.id });
        return res.json({ message: 'Reaction removed' });
      }
      reaction.type = type;
      await reaction.save();
    } else {
      reaction = await models.Reaction.create({ postId: parseInt(postId), userId: req.user.id, type });
    }
    const full = await models.Reaction.findOne({
      where: { id: reaction.id },
      include: [{ model: models.User, as: 'user', attributes: ['id', 'name'] }]
    });
    io.emit('reaction-created', { postId, reaction: full });
    const post = await models.Post.findByPk(postId);
    if (post && post.userId !== req.user.id) {
      io.to('user-' + post.userId).emit('notification', { type: 'reaction', postId, reaction: full, from: req.user.name });
    }
    res.json(full);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ STORIES ============
app.post('/api/stories', authMiddleware, upload.single('media'), async (req, res) => {
  try {
    const { text } = req.body;
    const media = req.file ? `/uploads/${req.file.filename}` : null;
    const expires_at = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const story = await models.Story.create({ userId: req.user.id, image: media, text: text || '', expires_at });
    const full = await models.Story.findOne({
      where: { id: story.id },
      include: [{ model: models.User, as: 'user', attributes: ['id', 'name', 'profile_pic'] }]
    });
    io.emit('story-created', full);
    res.json(full);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.get('/api/stories', authMiddleware, async (req, res) => {
  try {
    const { Op } = require('sequelize');
    const stories = await models.Story.findAll({
      where: { expires_at: { [Op.gt]: new Date() } },
      include: [{ model: models.User, as: 'user', attributes: ['id', 'name', 'profile_pic'] }],
      order: [['createdAt', 'DESC']]
    });
    res.json(stories);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ GROUPS ============
app.post('/api/groups', authMiddleware, async (req, res) => {
  try {
    const { name, description, privacy } = req.body;
    const group = await models.Group.create({ name, description, privacy: privacy || 'public', ownerId: req.user.id });
    await models.GroupMember.create({ groupId: group.id, userId: req.user.id, role: 'admin' });
    res.json(group);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/groups/:groupId/join', authMiddleware, async (req, res) => {
  try {
    const { groupId } = req.params;
    const existing = await models.GroupMember.findOne({ where: { groupId: parseInt(groupId), userId: req.user.id } });
    if (existing) return res.json({ message: 'Already a member' });
    await models.GroupMember.create({ groupId: parseInt(groupId), userId: req.user.id, role: 'member' });
    res.json({ message: 'Joined group' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ FRIENDS ============
app.post('/api/friends/request', authMiddleware, async (req, res) => {
  try {
    const { userId } = req.body;
    if (parseInt(userId) === req.user.id) return res.status(400).json({ error: 'Cannot add yourself' });
    const existing = await models.Friendship.findOne({
      where: {
        [models.Sequelize.Op.or]: [
          { senderId: req.user.id, receiverId: parseInt(userId) },
          { senderId: parseInt(userId), receiverId: req.user.id }
        ]
      }
    });
    if (existing) {
      if (existing.status === 'accepted') return res.json({ message: 'Already friends' });
      return res.json({ message: 'Request already sent' });
    }
    await models.Friendship.create({ senderId: req.user.id, receiverId: parseInt(userId), status: 'pending' });
    io.to('user-' + userId).emit('notification', { type: 'friend_request', from: req.user.name, userId: req.user.id });
    res.json({ message: 'Friend request sent' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/friends/:friendshipId/accept', authMiddleware, async (req, res) => {
  try {
    const friendship = await models.Friendship.findByPk(req.params.friendshipId);
    if (!friendship) return res.status(404).json({ error: 'Request not found' });
    if (friendship.receiverId !== req.user.id) return res.status(403).json({ error: 'Unauthorized' });
    friendship.status = 'accepted';
    await friendship.save();
    io.to('user-' + friendship.senderId).emit('notification', { type: 'friend_accepted', from: req.user.name });
    res.json({ message: 'Friend request accepted' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ MESSAGES ============
app.get('/api/messages/:userId', authMiddleware, async (req, res) => {
  try {
    const messages = await models.Message.findAll({
      where: {
        [models.Sequelize.Op.or]: [
          { senderId: req.user.id, receiverId: parseInt(req.params.userId) },
          { senderId: parseInt(req.params.userId), receiverId: req.user.id }
        ]
      },
      include: [
        { model: models.User, as: 'sender', attributes: ['id', 'name', 'profile_pic'] },
        { model: models.User, as: 'receiver', attributes: ['id', 'name', 'profile_pic'] }
      ],
      order: [['createdAt', 'ASC']]
    });
    res.json(messages);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ PROFILE ============
app.get('/api/users/:userId', authMiddleware, async (req, res) => {
  try {
    const user = await models.User.findByPk(req.params.userId, {
      attributes: ['id', 'name', 'email', 'role', 'profile_pic', 'cover_photo', 'bio', 'location', 'website', 'is_online', 'last_seen']
    });
    if (!user) return res.status(404).json({ error: 'User not found' });
    res.json(user);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.put('/api/users/profile', authMiddleware, async (req, res) => {
  try {
    const { name, bio, location, website } = req.body;
    const user = await models.User.findByPk(req.user.id);
    if (name) user.name = name;
    if (bio) user.bio = bio;
    if (location) user.location = location;
    if (website) user.website = website;
    await user.save();
    res.json({ message: 'Profile updated', user });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

app.post('/api/users/profile-pic', authMiddleware, upload.single('file'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const url = `/uploads/${req.file.filename}`;
    const user = await models.User.findByPk(req.user.id);
    user.profile_pic = url;
    await user.save();
    res.json({ url, message: 'Profile picture updated' });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ============ START SERVER ============
(async () => {
  try {
    await sequelize.authenticate();
    console.log('✅ SQLite Database connected');
    await initModels();
    await sequelize.sync({ alter: true });
    console.log('✅ Database synced');
    server.listen(PORT, () => {
      console.log(`🚀 Server running on http://localhost:${PORT}`);
      console.log(`📧 Allowed domain: @${ALLOWED_DOMAIN}`);
    });
  } catch (err) {
    console.error('❌ Database error:', err);
    process.exit(1);
  }
})();

// ============ SOCKET.IO ============
io.on('connection', (socket) => {
  console.log('🔌 Socket connected:', socket.id);
  let currentUserId = null;

  socket.on('identify', async (userId) => {
    currentUserId = userId;
    socket.join('user-' + userId);
    await models.User.update({ is_online: true, last_seen: new Date() }, { where: { id: userId } });
    io.emit('user-online', { userId, status: 'online' });
    console.log('👤 User identified:', userId);
  });

  socket.on('join-room', (room) => {
    socket.join(room);
    console.log(`📡 ${socket.id} joined room: ${room}`);
  });

  socket.on('chat-message', async (payload) => {
    const { room, msg, toUser, image } = payload;
    try {
      const message = await models.Message.create({
        content: msg, image: image || null, senderId: currentUserId, receiverId: toUser || null, is_read: false
      });
      const full = await models.Message.findOne({
        where: { id: message.id },
        include: [{ model: models.User, as: 'sender', attributes: ['id', 'name', 'profile_pic'] }]
      });
      io.to(room).emit('chat-message', full);
      if (toUser) {
        io.to('user-' + toUser).emit('notification', { type: 'message', from: currentUserId, message: full });
      }
    } catch (err) {
      console.error('❌ Message save error:', err);
    }
  });

  socket.on('typing', (data) => {
    const { room, isTyping } = data;
    socket.to(room).emit('typing', { userId: currentUserId, isTyping });
  });

  socket.on('webrtc-offer', (p) => {
    if (p && p.target) io.to(p.target).emit('webrtc-offer', { from: socket.id, sdp: p.sdp });
  });
  
  socket.on('webrtc-answer', (p) => {
    if (p && p.target) io.to(p.target).emit('webrtc-answer', { from: socket.id, sdp: p.sdp });
  });
  
  socket.on('webrtc-ice', (p) => {
    if (p && p.target) io.to(p.target).emit('webrtc-ice', { from: socket.id, candidate: p.candidate });
  });

  socket.on('disconnect', async () => {
    console.log('🔌 Socket disconnected:', socket.id);
    if (currentUserId) {
      await models.User.update({ is_online: false, last_seen: new Date() }, { where: { id: currentUserId } });
      io.emit('user-offline', { userId: currentUserId, status: 'offline' });
    }
  });
});

module.exports = { app, server };