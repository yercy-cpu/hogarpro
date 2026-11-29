import nodemailer from 'nodemailer';

/**
 * Crea el emisor de correos según SMTP_MODE.
 * En desarrollo/local con SMTP_MODE=console imprime el código y el mensaje en consola
 * para poder probar verificación y recuperación de cuenta sin conexión a internet.
 */
export function createMailSender() {
 const mode = (process.env.SMTP_MODE || '').trim().toLowerCase();
 if (mode === 'console' && process.env.NODE_ENV !== 'production') {
  return async (emailOrPayload, legacyCode) => {
   const payload = typeof emailOrPayload === 'string'
    ? {
       to: emailOrPayload,
       subject: 'Código de verificación de HogarPro',
       text: `Tu código de verificación de HogarPro es ${legacyCode}. Vence en 10 minutos. Si no solicitaste este código, ignora este correo.`,
       code: legacyCode,
      }
    : emailOrPayload;
   console.log(`[HogarPro SMTP_MODE=console] Para: ${payload.to} | ${payload.subject} | ${payload.text}`);
   return { mode: 'console' };
  };
 }

 const { SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
 const secure = SMTP_SECURE === 'true';
 const port = Number(SMTP_PORT || (secure ? 465 : 587));
 if (!SMTP_HOST || !SMTP_FROM || !SMTP_USER || !SMTP_PASSWORD || !Number.isInteger(port) || port < 1 || port > 65535) {
  return null;
 }
 const transport = nodemailer.createTransport({
  host: SMTP_HOST,
  port,
  secure,
  requireTLS: !secure,
  auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
  connectionTimeout: 4000,
  greetingTimeout: 4000,
  socketTimeout: 5000,
  dnsTimeout: 4000,
  disableFileAccess: true,
  disableUrlAccess: true,
 });
 return async (emailOrPayload, legacyCode) => {
  const payload = typeof emailOrPayload === 'string'
   ? {
      to: emailOrPayload,
      subject: 'Código de verificación de HogarPro',
      text: `Tu código de verificación de HogarPro es ${legacyCode}. Vence en 10 minutos. Si no solicitaste este código, ignora este correo.`,
     }
   : emailOrPayload;
  const result = await transport.sendMail({
   from: SMTP_FROM,
   to: { address: payload.to, name: '' },
   subject: payload.subject,
   text: payload.text,
  });
  if (!result.accepted?.length) throw new Error('El servidor SMTP no aceptó al destinatario.');
  return { mode: 'smtp' };
 };
}
