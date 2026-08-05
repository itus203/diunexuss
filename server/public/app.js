(function() {
  const API = '';
  let token = null;
  let socket = null;
  let pc = null;
  let currentUserId = null;
  let currentRoom = 'global';

  // Menu Toggle
  try {
    const lineContainer = document.querySelector(".line-container");
    const menu = document.querySelector(".menu");
    if (lineContainer && menu) {
      lineContainer.addEventListener("click", () => {
        lineContainer.classList.toggle("active");
        menu.classList.toggle("active");
      });
    }
  } catch (e) { console.warn('menu script load', e); }

  // Register
  document.getElementById('registerBtn').onclick = async () => {
    const name = document.getElementById('rname').value.trim();
    const email = document.getElementById('remail').value.trim();
    const password = document.getElementById('rpassword').value;
    const role = document.getElementById('rrole').value;

    if (!name || !email || !password) {
      return alert('Please fill all fields');
    }

    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password, role })
      });
      const j = await res.json();
      if (j.error) return alert('❌ ' + j.error);
      
      alert('✅ OTP sent to your email!');
      document.getElementById('verifySection').style.display = 'block';
      document.getElementById('verifyEmail').value = email;
      
      if (j.preview) {
        document.getElementById('previewLink').innerHTML = 
          '📧 Preview: <a target="_blank" href="' + j.preview + '">Open email preview</a>';
      }
    } catch (err) {
      alert('❌ Server error. Make sure the server is running.');
      console.error(err);
    }
  };

  // Verify OTP
  document.getElementById('verifyBtn').onclick = async () => {
    const email = document.getElementById('verifyEmail').value.trim();
    const otp = document.getElementById('verifyOtp').value.trim();

    if (!email || !otp) {
      return alert('Please enter email and OTP');
    }

    try {
      const res = await fetch('/api/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp })
      });
      const j = await res.json();
      if (j.error) return alert('❌ ' + j.error);
      
      alert('✅ ' + j.message);
      document.getElementById('verifySection').style.display = 'none';
      document.getElementById('verifyOtp').value = '';
    } catch (err) {
      alert('❌ Server error');
      console.error(err);
    }
  };

  // Resend OTP
  document.getElementById('resendBtn').onclick = async () => {
    const email = document.getElementById('verifyEmail').value.trim();

    if (!email) {
      return alert('Please enter email');
    }

    try {
      const res = await fetch('/api/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });
      const j = await res.json();
      if (j.error) return alert('❌ ' + j.error);
      
      alert('✅ OTP resent! Check your email.');
      if (j.preview) {
        document.getElementById('previewLink').innerHTML = 
          '📧 Preview: <a target="_blank" href="' + j.preview + '">Open email preview</a>';
      }
    } catch (err) {
      alert('❌ Server error');
      console.error(err);
    }
  };

  // Login
  document.getElementById('loginBtn').onclick = async () => {
    const email = document.getElementById('lemail').value.trim();
    const password = document.getElementById('lpassword').value;

    if (!email || !password) {
      return alert('Please enter email and password');
    }

    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const j = await res.json();
      if (j.error) return alert('❌ ' + j.error);
      
      token = j.token;
      currentUserId = j.user.id;
      
      document.getElementById('auth').style.display = 'none';
      document.getElementById('mainPanel').style.display = 'block';
      document.getElementById('userName').innerText = j.user.name || j.user.email;
      document.getElementById('userRole').innerText = j.user.role;
      document.getElementById('menuUserName').innerText = j.user.name || j.user.email;
      
      initSocket();
      loadPosts();
      loadStories();
    } catch (err) {
      alert('❌ Server error');
      console.error(err);
    }
  };

  // Logout
  document.getElementById('logoutBtn').onclick = () => {
    token = null;
    if (socket) socket.disconnect();
    location.reload();
  };

  // Create Post
  document.getElementById('postBtn').onclick = async () => {
    const content = document.getElementById('postContent').value.trim();
    const imageFile = document.getElementById('postImage').files[0];

    if (!content && !imageFile) {
      return alert('Please write something or add an image');
    }

    try {
      let imageUrl = null;
      
      if (imageFile) {
        const formData = new FormData();
        formData.append('file', imageFile);
        const uploadRes = await fetch('/api/upload', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + token },
          body: formData
        });
        const uploadData = await uploadRes.json();
        if (uploadData.url) imageUrl = uploadData.url;
      }

      const res = await fetch('/api/posts', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token 
        },
        body: JSON.stringify({ content, image: imageUrl })
      });
      
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || 'Failed to create post');
      }
      
      document.getElementById('postContent').value = '';
      document.getElementById('postImage').value = '';
      loadPosts();
    } catch (err) {
      alert('❌ ' + err.message);
      console.error(err);
    }
  };

  // Load Posts
  async function loadPosts() {
    try {
      const res = await fetch('/api/posts', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      if (!res.ok) throw new Error('Failed to load posts');
      const posts = await res.json();
      renderPosts(posts);
    } catch (err) {
      console.error('Load posts error:', err);
      document.getElementById('feed').innerHTML = '<p style="color:#666;">Failed to load posts. Please refresh.</p>';
    }
  }

  // Render Posts
  function renderPosts(posts) {
    const el = document.getElementById('feed');
    el.innerHTML = '';

    if (!posts || posts.length === 0) {
      el.innerHTML = '<p style="color:#666;text-align:center;padding:20px;">No posts yet. Be the first to post!</p>';
      return;
    }

    posts.forEach(p => {
      const div = document.createElement('div');
      div.className = 'post';
      
      const author = p.author && (p.author.name || p.author.email) || 'Unknown';
      const profilePic = p.author && p.author.profile_pic ? p.author.profile_pic : 'https://images.pexels.com/photos/5944321/pexels-photo-5944321.jpeg?auto=compress&cs=tinysrgb&dpr=2&w=500';
      
      let html = `
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;">
          <img src="${profilePic}" style="width:40px;height:40px;border-radius:50%;object-fit:cover;">
          <div>
            <b style="font-size:15px;">${author}</b>
            <div style="font-size:12px;color:#606770;">${new Date(p.createdAt).toLocaleString()}</div>
          </div>
        </div>
        <div style="font-size:15px;color:#1c1e21;margin:8px 0;line-height:1.5;">${p.content}</div>
      `;

      if (p.image) {
        html += `<img src="${p.image}" style="max-width:100%;border-radius:8px;margin:8px 0;">`;
      }

      const likeCount = p.reactions ? p.reactions.length : 0;
      const commentCount = p.comments ? p.comments.length : 0;
      const userLiked = p.reactions && p.reactions.some(r => r.userId === currentUserId);

      html += `
        <div class="post-actions">
          <button data-id="${p.id}" class="likeBtn ${userLiked ? 'liked' : ''}">
            <i class="fas fa-thumbs-up"></i> ${likeCount > 0 ? likeCount : ''} Like
          </button>
          <button data-id="${p.id}" class="commentBtn">
            <i class="fas fa-comment"></i> ${commentCount > 0 ? commentCount : ''} Comment
          </button>
          <button data-id="${p.id}" class="shareBtn">
            <i class="fas fa-share"></i> Share
          </button>
        </div>
      `;

      if (p.comments && p.comments.length > 0) {
        html += `<div style="margin-top:10px;padding-top:10px;border-top:1px solid #e4e6eb;">`;
        p.comments.slice(0, 3).forEach(c => {
          const cAuthor = c.author ? c.author.name || c.author.email : 'Unknown';
          html += `
            <div style="display:flex;gap:8px;margin:6px 0;font-size:14px;">
              <b>${cAuthor}:</b>
              <span>${c.content}</span>
            </div>
          `;
        });
        if (p.comments.length > 3) {
          html += `<div style="color:#606770;font-size:13px;cursor:pointer;">View all ${p.comments.length} comments</div>`;
        }
        html += `</div>`;
      }

      div.innerHTML = html;
      el.appendChild(div);
    });

    // Like button
    document.querySelectorAll('.likeBtn').forEach(btn => {
      btn.onclick = async (e) => {
        const id = e.currentTarget.getAttribute('data-id');
        try {
          const res = await fetch('/api/posts/' + id + '/reactions', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ type: 'like' })
          });
          if (res.ok) loadPosts();
        } catch (err) {
          console.error('Like error:', err);
        }
      };
    });

    // Comment button
    document.querySelectorAll('.commentBtn').forEach(btn => {
      btn.onclick = async (e) => {
        const id = e.currentTarget.getAttribute('data-id');
        const content = prompt('Write a comment:');
        if (!content) return;
        try {
          const res = await fetch('/api/posts/' + id + '/comments', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify({ content })
          });
          if (res.ok) loadPosts();
        } catch (err) {
          console.error('Comment error:', err);
        }
      };
    });

    // Share button
    document.querySelectorAll('.shareBtn').forEach(btn => {
      btn.onclick = async (e) => {
        const id = e.currentTarget.getAttribute('data-id');
        if (navigator.share) {
          try {
            await navigator.share({
              title: 'Diunexuss Post',
              text: 'Check out this post on Diunexuss!',
              url: window.location.origin + '/post/' + id
            });
          } catch (err) {
            console.log('Share cancelled');
          }
        } else {
          const url = window.location.origin + '/post/' + id;
          navigator.clipboard.writeText(url).then(() => {
            alert('🔗 Post link copied to clipboard!');
          }).catch(() => {
            prompt('Copy this link:', url);
          });
        }
      };
    });
  }

  // Load Stories
  async function loadStories() {
    try {
      const res = await fetch('/api/stories', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      if (!res.ok) return;
      const stories = await res.json();
      if (stories && stories.length > 0) {
        const feed = document.getElementById('feed');
        const storyDiv = document.createElement('div');
        storyDiv.style.cssText = 'background:white;padding:15px;border-radius:10px;margin-bottom:15px;display:flex;gap:15px;overflow-x:auto;';
        
        stories.forEach(s => {
          const user = s.user || {};
          const img = s.image || 'https://images.pexels.com/photos/5944321/pexels-photo-5944321.jpeg?auto=compress&cs=tinysrgb&dpr=2&w=500';
          storyDiv.innerHTML += `
            <div style="flex:0 0 80px;text-align:center;cursor:pointer;" onclick="viewStory(${s.id})">
              <img src="${img}" style="width:70px;height:70px;border-radius:50%;object-fit:cover;border:3px solid #1877f2;padding:2px;">
              <div style="font-size:12px;color:#1c1e21;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${user.name || 'User'}</div>
            </div>
          `;
        });
        
        feed.prepend(storyDiv);
      }
    } catch (err) {
      console.error('Load stories error:', err);
    }
  }

  window.viewStory = function(storyId) {
    alert('📸 Story view feature coming soon!');
  };

  // Socket.IO
  function initSocket() {
    socket = io();

    socket.on('connect', () => {
      console.log('🔌 Socket connected:', socket.id);
      if (currentUserId) socket.emit('identify', currentUserId);
    });

    // Chat
    document.getElementById('joinRoom').onclick = () => {
      const r = document.getElementById('chatRoom').value.trim() || 'global';
      currentRoom = r;
      socket.emit('join-room', r);
      document.getElementById('messages').innerHTML = `<div style="color:#606770;">Joined room: ${r}</div>`;
    };

    document.getElementById('sendChat').onclick = () => {
      const msg = document.getElementById('chatInput').value.trim();
      if (!msg) return;
      const room = document.getElementById('chatRoom').value.trim() || 'global';
      socket.emit('chat-message', { 
        room, 
        msg, 
        from: 'me', 
        fromUser: currentUserId,
        toUser: null 
      });
      document.getElementById('chatInput').value = '';
    };

    document.getElementById('chatInput').addEventListener('keypress', (e) => {
      if (e.key === 'Enter') {
        document.getElementById('sendChat').click();
      }
    });

    socket.on('chat-message', (m) => {
      const box = document.getElementById('messages');
      const d = document.createElement('div');
      const senderName = m.sender ? m.sender.name || 'User' : 'Unknown';
      d.innerText = `[${new Date(m.createdAt || Date.now()).toLocaleTimeString()}] ${senderName}: ${m.content || m.msg}`;
      box.appendChild(d);
      box.scrollTop = box.scrollHeight;
    });

    // Real-time updates
    socket.on('post-created', () => loadPosts());
    socket.on('post-deleted', () => loadPosts());
    socket.on('comment-created', () => loadPosts());
    socket.on('reaction-created', () => loadPosts());

    // Notifications
    socket.on('notification', (n) => {
      let message = '';
      switch(n.type) {
        case 'comment': message = '💬 ' + (n.from || 'Someone') + ' commented on your post'; break;
        case 'reaction': message = '❤️ ' + (n.from || 'Someone') + ' reacted to your post'; break;
        case 'friend_request': message = '👤 ' + (n.from || 'Someone') + ' sent you a friend request'; break;
        case 'friend_accepted': message = '🤝 ' + (n.from || 'Someone') + ' accepted your friend request'; break;
        case 'message': message = '💬 ' + (n.from || 'Someone') + ' sent you a message'; break;
        default: message = '🔔 New notification';
      }
      showNotification(message);
    });

    // WebRTC
    document.getElementById('startCall').onclick = async () => {
      try {
        pc = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
        });

        const localStream = await navigator.mediaDevices.getUserMedia({ 
          audio: true, 
          video: true 
        });
        document.getElementById('localVideo').srcObject = localStream;
        localStream.getTracks().forEach(track => pc.addTrack(track, localStream));

        pc.ontrack = (ev) => {
          document.getElementById('remoteVideo').srcObject = ev.streams[0];
        };

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            socket.emit('webrtc-ice', {
              target: document.getElementById('chatRoom').value.trim() || 'global',
              candidate: e.candidate
            });
          }
        };

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        socket.emit('webrtc-offer', {
          target: document.getElementById('chatRoom').value.trim() || 'global',
          sdp: offer
        });

        showNotification('📹 Call started...');
      } catch (err) {
        alert('❌ Camera/Microphone access denied: ' + err.message);
        console.error(err);
      }
    };

    socket.on('webrtc-offer', async (p) => {
      try {
        const answerPc = new RTCPeerConnection({
          iceServers: [{ urls: 'stun:stun.l.google.com:19302' }]
        });

        const localStream = await navigator.mediaDevices.getUserMedia({ 
          audio: true, 
          video: true 
        });
        document.getElementById('localVideo').srcObject = localStream;
        localStream.getTracks().forEach(track => answerPc.addTrack(track, localStream));

        answerPc.ontrack = (ev) => {
          document.getElementById('remoteVideo').srcObject = ev.streams[0];
        };

        answerPc.onicecandidate = (e) => {
          if (e.candidate) {
            socket.emit('webrtc-ice', {
              target: p.from,
              candidate: e.candidate
            });
          }
        };

        await answerPc.setRemoteDescription(p.sdp);
        const ans = await answerPc.createAnswer();
        await answerPc.setLocalDescription(ans);
        socket.emit('webrtc-answer', {
          target: p.from,
          sdp: ans
        });

        pc = answerPc;
      } catch (err) {
        console.error('WebRTC answer error:', err);
      }
    });

    socket.on('webrtc-answer', async (p) => {
      if (!pc) return;
      try {
        await pc.setRemoteDescription(p.sdp);
      } catch (err) {
        console.error('Set remote description error:', err);
      }
    });

    socket.on('webrtc-ice', async (p) => {
      if (!pc) return;
      try {
        const candidate = new RTCIceCandidate(p.candidate);
        await pc.addIceCandidate(candidate);
      } catch (err) {
        console.error('ICE candidate error:', err);
      }
    });

    socket.on('disconnect', () => {
      console.log('🔌 Socket disconnected');
    });
  }

  // Show Notification
  function showNotification(message) {
    let container = document.getElementById('notificationContainer');
    if (!container) {
      container = document.createElement('div');
      container.id = 'notificationContainer';
      container.style.cssText = `
        position: fixed;
        top: 70px;
        right: 20px;
        z-index: 9999;
        max-width: 350px;
        width: 100%;
      `;
      document.body.appendChild(container);
    }

    const notif = document.createElement('div');
    notif.style.cssText = `
      background: white;
      padding: 15px 20px;
      border-radius: 10px;
      box-shadow: 0 4px 12px rgba(0,0,0,0.15);
      margin-bottom: 10px;
      color: #1c1e21;
      font-size: 14px;
      animation: slideIn 0.3s ease;
      border-left: 4px solid #1877f2;
    `;
    notif.innerText = message;

    container.appendChild(notif);

    setTimeout(() => {
      notif.style.animation = 'slideOut 0.3s ease';
      setTimeout(() => {
        if (notif.parentNode) notif.remove();
      }, 300);
    }, 5000);
  }

  // Add CSS animations
  const style = document.createElement('style');
  style.textContent = `
    @keyframes slideIn {
      from { transform: translateX(100%); opacity: 0; }
      to { transform: translateX(0); opacity: 1; }
    }
    @keyframes slideOut {
      from { transform: translateX(0); opacity: 1; }
      to { transform: translateX(100%); opacity: 0; }
    }
  `;
  document.head.appendChild(style);

  console.log('🚀 Diunexuss app loaded successfully!');
})();