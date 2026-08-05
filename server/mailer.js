const nodemailer = require('nodemailer');

async function createTransporter() {
  if (process.env.SMTP_HOST && process.env.SMTP_USER) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
      }
    });
  }

  // Dev: Ethereal test account
  const testAccount = await nodemailer.createTestAccount();
  const transporter = nodemailer.createTransport({
    host: 'smtp.ethereal.email',
    port: 587,
    secure: false,
    auth: {
      user: testAccount.user,
      pass: testAccount.pass
    }
  });
  console.log('📧 Ethereal email account created for testing');
  return transporter;
}

let cachedTransporter = null;

async function getTransporter() {
  if (!cachedTransporter) cachedTransporter = await createTransporter();
  return cachedTransporter;
}

async function sendMail({ to, subject, text, html }) {
  try {
    const transporter = await getTransporter();
    const info = await transporter.sendMail({ 
      from: process.env.EMAIL_FROM || 'no-reply@diunexuss.local', 
      to, 
      subject, 
      text, 
      html 
    });
    const preview = nodemailer.getTestMessageUrl(info);
    if (preview) {
      console.log('📧 Email preview URL:', preview);
    }
    return { info, preview };
  } catch (error) {
    console.error('❌ Email send error:', error);
    return { info: null, preview: null, error: error.message };
  }
}

module.exports = { sendMail };