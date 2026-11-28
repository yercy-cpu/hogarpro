import nodemailer from 'nodemailer';

export function smtpSender(messageFor) {
  const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  const secure = SMTP_SECURE === 'true';
  const port = Number(SMTP_PORT || (secure ? 465 : 587));
  if (!SMTP_HOST || !SMTP_FROM || !SMTP_USER || !SMTP_PASSWORD || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  const transport = nodemailer.createTransport({
    host: SMTP_HOST, port, secure, requireTLS: !secure,
    auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
    connectionTimeout: 4000, greetingTimeout: 4000, socketTimeout: 5000, dnsTimeout: 4000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  return async (email, code) => {
    const result = await transport.sendMail({ from: SMTP_FROM, to: { address: email, name: '' }, ...messageFor(code) });
    if (!result.accepted?.length) throw new Error('El servidor SMTP no aceptó al destinatario.');
  };
}
